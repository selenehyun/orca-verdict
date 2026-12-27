// Where cue targets are on screen: `data-anchor` elements, code line ranges in the Monaco editors
// (getScrolledVisiblePosition, so editor scroll and view zones count), and the code view's edges.
// Watches scroll, resize and editor layout, and tells the controller when targets moved.
import { withoutTitles } from '../../src/moved'
import type { AnchorRef, Side } from '../../src/cursor/cue'
import type { UserKind } from '../../src/cursor/engine'
import type { CursorEvent } from '../../src/cursor/screen'
import { selectionExcerpt, selKey, Settle, type Selected } from '../../src/cursor/interact'
import { edgeOf, linesRect, modKey, type Rect } from '../../src/cursor/geometry'
import { PrClock, type HunkInView } from '../../src/cursor/pr-signals'
import { offPlace } from '../diff'
import * as monaco from '../../vendor/monaco/monaco.js'

/** One editor showing code the cursor may point at, with its model-line ↔ file-line mapping. */
export type CodeView = {
  path: string
  side: Side
  editor: monaco.editor.ICodeEditor
  toModel(line: number): number | undefined
  fromModel(modelLine: number): number | undefined
  /** Between these model lines a row stands in place of code: a selection over it opens it, and counts only then. */
  hides?(from: number, to: number): boolean
}

export type AnchorHost = {
  codeViews(): CodeView[]
  /** The element whose box is the code viewport (it scrolls, or holds the editor that does). */
  viewport(): HTMLElement
}

/** The highlighter's sweep (style.ts `ac-sweep`). */
const SWEEP_MS = 420
export const toRect = (r: DOMRect): Rect => ({ x: r.left, y: r.top, w: r.width, h: r.height })

export class Anchors {
  private watched = new WeakSet<object>()
  private painted = new Map<monaco.editor.ICodeEditor, { deco: monaco.editor.IEditorDecorationsCollection; timers: number[]; range: string; sweeping: boolean; set: (className: string) => void }>()
  private frame = 0
  private moved: (() => void) | null = null

  constructor(private host: AnchorHost) {}

  element(id: string): HTMLElement | null {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`)) {
      const r = el.getBoundingClientRect()
      if (r.width || r.height) return el
    }
    return null
  }

  /** The code view showing a lines target. */
  private viewOf(ref: Extract<AnchorRef, { kind: 'lines' }>): CodeView | undefined {
    return this.host.codeViews().find((v) => v.path === ref.path && v.side === ref.side)
  }

  view(): Rect {
    return toRect(this.host.viewport().getBoundingClientRect())
  }

  /** The target's box on screen, or null when it is not on this screen at all. */
  rect(ref: AnchorRef): Rect | null {
    if (ref.kind === 'viewport') return this.view()
    if (ref.kind === 'element') {
      const el = this.element(ref.id)
      if (!el) return null
      const box = toRect(el.getBoundingClientRect())
      return { ...box, y: box.y + offPlace(el) }
    }
    const cv = this.viewOf(ref)
    if (!cv) return null
    const from = cv.toModel(ref.line)
    const to = cv.toModel(ref.endLine) ?? from
    const node = cv.editor.getDomNode()
    if (!from || !to || !node) return null
    const box = node.getBoundingClientRect()
    if (!box.width) return null
    const a = cv.editor.getScrolledVisiblePosition({ lineNumber: from, column: 1 })
    const b = cv.editor.getScrolledVisiblePosition({ lineNumber: to, column: 1 })
    if (!a || !b) return null
    return linesRect(toRect(box), a.top, b.top, b.height, cv.editor.getLayoutInfo().contentLeft)
  }

  /** The target lines' own text on screen (from the text start to the longest line's end) and one
   *  line's height, or null. A box about code sits beside it, not on it. */
  text(ref: AnchorRef): { text: Rect; line: number } | null {
    if (ref.kind !== 'lines') return null
    const cv = this.viewOf(ref)
    const from = cv?.toModel(ref.line)
    const to = cv?.toModel(ref.endLine) ?? from
    const model = cv?.editor.getModel()
    const node = cv?.editor.getDomNode()
    if (!cv || !from || !to || !model || !node) return null
    const box = node.getBoundingClientRect()
    const left = box.left + cv.editor.getLayoutInfo().contentLeft
    let end = left, top = Infinity, bottom = -Infinity, line = 0
    for (let l = from; l <= to; l++) {
      const p = cv.editor.getScrolledVisiblePosition({ lineNumber: l, column: model.getLineMaxColumn(l) })
      if (!p) continue
      end = Math.max(end, box.left + p.left)
      top = Math.min(top, box.top + p.top)
      bottom = Math.max(bottom, box.top + p.top + p.height)
      line ||= p.height
    }
    return line ? { text: { x: left, y: top, w: end - left, h: bottom - top }, line } : null
  }

  /** Above or below the code viewport, or null when any of it shows (or it is not here). */
  offscreen(ref: AnchorRef): 'top' | 'bottom' | null {
    const r = this.rect(ref)
    return r ? edgeOf(r, this.view()) : null
  }

  /** Element anchors on screen now (for the director's snapshot). */
  present(): string[] {
    const view = { x: 0, y: 0, w: innerWidth, h: innerHeight }
    const ids = new Set<string>()
    for (const el of document.querySelectorAll<HTMLElement>('[data-anchor]')) {
      const r = el.getBoundingClientRect()
      if ((r.width || r.height) && !edgeOf(toRect(r), view)) ids.add(el.dataset.anchor!)
    }
    return [...ids]
  }

  /** Code lines in view, as file line numbers, per editor. */
  visible(): { path: string; side: Side; from: number; to: number }[] {
    const view = this.view()
    const out: { path: string; side: Side; from: number; to: number }[] = []
    for (const cv of this.host.codeViews()) {
      const node = cv.editor.getDomNode()
      const box = node?.getBoundingClientRect()
      if (!box || !box.width) continue
      const top = Math.max(box.top, view.y) + 2
      const bottom = Math.min(box.bottom, view.y + view.h) - 2
      if (bottom <= top) continue
      const x = box.left + cv.editor.getLayoutInfo().contentLeft + 4
      const a = fileLine(cv, cv.editor.getTargetAtClientPoint(x, top)?.position?.lineNumber, 1)
      const b = fileLine(cv, cv.editor.getTargetAtClientPoint(x, bottom)?.position?.lineNumber, -1)
      if (a && b && b >= a) out.push({ path: cv.path, side: cv.side, from: a, to: b })
    }
    return out
  }

  /** The code line at the vertical middle of the code view (a hunk header: the line below it), or undefined. */
  centre(): { path: string; side: Side; line: number } | undefined {
    const v = this.view()
    const y = v.y + v.h / 2
    for (const cv of this.host.codeViews()) {
      const box = cv.editor.getDomNode()?.getBoundingClientRect()
      if (!box || !box.width || y < box.top || y > box.bottom) continue
      const line = fileLine(cv, cv.editor.getTargetAtClientPoint(box.left + cv.editor.getLayoutInfo().contentLeft + 4, y)?.position?.lineNumber, 1)
      if (line) return { path: cv.path, side: cv.side, line }
    }
    return undefined
  }

  /** The code line under a point, or undefined. */
  lineAt(x: number, y: number, el: Element | null): { path: string; side: Side; line: number } | undefined {
    for (const cv of this.host.codeViews()) {
      const node = cv.editor.getDomNode()
      if (!node || !el || !node.contains(el)) continue
      const no = fileLine(cv, cv.editor.getTargetAtClientPoint(x, y)?.position?.lineNumber, 0)
      return no ? { path: cv.path, side: cv.side, line: no } : undefined
    }
    return undefined
  }

  /** The highlighter on code: a Monaco decoration that sweeps in, holds `ms`, and fades. Painting the
   *  range already painted only holds it longer: it does not sweep again. The sweep and the fade are
   *  classes of their own for their time only, because Monaco redraws a line's decorations whenever
   *  the line changes (a selection, the uses painted) and a CSS animation on it would replay. */
  paint(ref: AnchorRef, ms = 4000) {
    if (ref.kind !== 'lines') return
    const cv = this.viewOf(ref)
    const from = cv?.toModel(ref.line)
    const to = cv?.toModel(ref.endLine) ?? from
    if (!cv || !from || !to) return
    let p = this.painted.get(cv.editor)
    if (!p) {
      const made = { deco: cv.editor.createDecorationsCollection(), timers: [] as number[], range: '', sweeping: false, set: (_: string) => {} }
      // The person's own selection takes over: a sweep still running is drawn full at once (Monaco redraws
      // the lines for the selection, which would start the sweep over).
      cv.editor.onDidChangeCursorSelection(() => made.sweeping && made.set('ac-hl'))
      this.painted.set(cv.editor, (p = made))
    }
    const mine = p
    const range = `${from}-${to}`
    const set = (mine.set = (className: string) => {
      mine.sweeping = className === 'ac-hl in'
      mine.deco.set([{ range: new monaco.Range(from, 1, to, 1), options: { isWholeLine: true, className } }])
    })
    const again = mine.range === range
    for (const t of mine.timers) clearTimeout(t)
    mine.range = range
    if (!again) set('ac-hl in')
    mine.timers = [
      window.setTimeout(() => set('ac-hl'), again ? 0 : SWEEP_MS),
      window.setTimeout(() => set('ac-hl out'), ms),
      window.setTimeout(() => {
        mine.deco.clear()
        mine.range = ''
      }, ms + 300)
    ]
  }

  private dragged?: monaco.editor.IEditorDecorationsCollection
  /** The guide's show of a drag: paints `k` (0-1) of the lines' text and gives its end on screen. It selects nothing. No `ref` clears it. */
  drag(ref?: AnchorRef, k = 1): Rect | null {
    this.dragged?.clear()
    const cv = ref?.kind === 'lines' ? this.viewOf(ref) : undefined
    const from = ref?.kind === 'lines' && cv?.toModel(ref.line)
    const model = cv?.editor.getModel()
    const box = cv?.editor.getDomNode()?.getBoundingClientRect()
    if (!cv || !from || !model || !box?.width || ref?.kind !== 'lines') return null
    const to = cv.toModel(ref.endLine) ?? from
    const start = model.getLineFirstNonWhitespaceColumn(from) || 1
    const a = model.getOffsetAt({ lineNumber: from, column: start })
    const end = model.getPositionAt(a + Math.round(k * (model.getOffsetAt({ lineNumber: to, column: model.getLineMaxColumn(to) }) - a)))
    this.dragged = cv.editor.createDecorationsCollection([{ range: new monaco.Range(from, start, end.lineNumber, end.column), options: { className: 'ac-hl' } }])
    const p = cv.editor.getScrolledVisiblePosition(end)
    return p && { x: box.left + p.left, y: box.top + p.top, w: 0, h: p.height }
  }

  /** Whether these lines are painted now (a highlight on them would only replay its sweep). */
  isPainted(ref: AnchorRef): boolean {
    if (ref.kind !== 'lines') return false
    const cv = this.viewOf(ref)
    const p = cv && this.painted.get(cv.editor)
    return !!p && p.range === `${cv.toModel(ref.line)}-${cv.toModel(ref.endLine) ?? cv.toModel(ref.line)}`
  }

  /** Calls `onMove` (once a frame at most) when targets may have moved: scroll, resize, editor layout. */
  watch(onMove: () => void) {
    this.moved = onMove
    const schedule = () => {
      if (this.frame) return
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        this.moved?.()
      })
    }
    document.addEventListener('scroll', schedule, { capture: true, passive: true })
    addEventListener('resize', schedule)
    this.schedule = schedule
    this.refresh()
  }
  private schedule = () => {}

  /** Picks up editors created since (the controller calls it after each render). */
  refresh() {
    for (const cv of this.host.codeViews()) {
      if (this.watched.has(cv.editor)) continue
      this.watched.add(cv.editor)
      cv.editor.onDidScrollChange(() => this.schedule())
      cv.editor.onDidLayoutChange(() => this.schedule())
      cv.editor.onDidChangeViewZones(() => this.schedule())
      cv.editor.onDidChangeHiddenAreas(() => this.schedule())
    }
  }
}

/** Nearest file line to a model line (hunk headers have none): `dir` 1 looks down, -1 up. */
export function fileLine(cv: CodeView, model: number | undefined, dir: 1 | -1 | 0): number | undefined {
  if (!model) return undefined
  for (let m = model, i = 0; m >= 1 && i < 40; m += dir || 1, i++) {
    const no = cv.fromModel(m)
    if (no) return no
    if (!dir) return undefined
  }
  return undefined
}

// ---- signals ----
// Turns raw input into the few discrete events the cursor reacts to. The mouse is never followed:
// a move only restarts a 600 ms rest timer; where it rests (as a target id) is the event.

export const REST_MS = 600
export const DWELL_S = [8, 20] as const
export const OFFSCREEN_MS = 1500
/** Browsing: a hunk still this long is likely to be studied: its 8 s plan is prefetched. */
export const PREFETCH_S = 2
export const TYPING_IDLE_MS = 1500
const FAST_PX_PER_MS = 3 // 3000 px/s
const SCROLL_SETTLE_MS = 800
const SCROLL_BURST_GAP_MS = 250

export type SignalHost = {
  /** The current finding's evidence lines, if there is one. */
  evidence(): AnchorRef | undefined
  /** The open card is in view and nothing modal is open: hesitation can count. */
  cardInView(): boolean
  /** The diff editors now (fresh each call: their line mapping changes with the hunks). */
  codeViews(): CodeView[]
  /** PR mode: the hunk at the middle of the code view, if any. */
  codeInView?(): HunkInView | undefined
  /** Browsing: a hunk has been centred and still for PREFETCH_S: its dwell plan can be asked early. True when it was
   *  (then not again for that hunk). */
  studying?(h: HunkInView): boolean
  /** The selection went away (or is being changed): what hung on it goes too. */
  selectionCleared(gone: boolean): void
}
const TEXT_MAX = 2000
const now = () => performance.now()
/** Cards and notes are view zones inside .monaco-editor (unified view): only Monaco's own code counts. */
const inCode = (el: Element | null | undefined) => !!el?.closest('.monaco-editor') && !el.closest('.zone')

export class Signals {
  /** Where the pointer rests: an anchor id, or `L42` (`old:L42` on the removed side). */
  rested: string | undefined
  private restedIn: string | undefined // the file of that line
  private typing = false
  private typingTimer = 0
  private restTimer = 0
  private dwellTimers: number[] = []
  private dwellFired = new Set<number>()
  /** Once open() was called: hunk-dwell, idle and skim. */
  private pr: PrClock | null = null
  private hunkTimers: number[] = []
  private idleTimer = 0
  private offTimer = 0
  private off: 'top' | 'bottom' | null = null
  private scroll = { at: 0, top: 0, el: null as EventTarget | null, fast: false, settle: 0 }
  private settle = new Settle()
  private settleTimer = 0
  private hooked = new WeakSet<object>()
  /** The last selection seen (code or text), settled or not: what a copy copies. */
  private seen: Selected | null = null
  private clicks = 1
  private codePress: Selected | null | undefined
  /** Where the last selection ends on screen now (it moves with scrolling). */
  private rangeAt?: () => { first: Rect; last: Rect } | null
  private endAt: (() => { x: number; y: number; h: number } | null) | null = null

  constructor(
    private anchors: Anchors,
    private host: SignalHost,
    private emit: (e: CursorEvent) => void,
    private user: (kind: UserKind) => void
  ) {
    document.addEventListener('keydown', (e) => this.onKey(e), true)
    // The keys of a composition are nobody's shortcut (editor/main.ts stops them): its text says they type.
    document.addEventListener('compositionupdate', () => (this.typed(), this.onInput('key')), true)
    document.addEventListener(
      'pointerdown',
      (e) => {
        if ((e.target as Element).closest('.ac-selection')) return
        this.settle.pointer(true, now())
        // A drag can split off an answer without dismissing the cue already on screen.
        this.codePress = inCode(e.target as Element) ? this.seen : undefined
        if (this.codePress === undefined) this.onInput('click')
      },
      true
    )
    document.addEventListener(
      'pointerup',
      () => {
        this.settle.pointer(false, now())
        if (this.codePress !== undefined && (this.seen === this.codePress || !this.seen || this.seen.how === 'click')) this.onInput('click')
        this.codePress = undefined
        this.arm()
      },
      true
    )
    // The click count: Chromium's pointerdown always says detail 0 (only synthetic events carried it), mousedown counts.
    document.addEventListener('mousedown', (e) => (this.clicks = e.detail || 1), true)
    document.addEventListener('selectionchange', () => this.onTextSelection())
    document.addEventListener('copy', (e) => this.onCopy(e), true)
    document.addEventListener('scroll', (e) => this.onScroll(e), { capture: true, passive: true })
    document.addEventListener('mousemove', (e) => this.onMove(e), { passive: true })
    document.documentElement.addEventListener('mouseleave', () => {
      clearTimeout(this.restTimer)
      this.rested = undefined
    })
    this.activity()
  }

  /** Starts browsing signals for this review. */
  open(countActivity: boolean) {
    this.pr = new PrClock(now(), countActivity)
    this.activity()
  }

  close() {
    this.pr = null
    clearTimeout(this.idleTimer)
    clearTimeout(this.scroll.settle)
    this.scroll.fast = false
    for (const t of this.hunkTimers) clearTimeout(t)
    this.prefetched.clear()
  }

  /** A new finding: hesitation counts from now, once per threshold, and its evidence is looked at afresh
   *  (off the same edge as the last one's is still news). */
  resetDwell() {
    this.dwellFired.clear()
    this.off = null
    clearTimeout(this.offTimer)
    this.activity()
  }

  /** Targets may have moved (scroll, layout): is the evidence still on screen? */
  check() {
    const ref = this.host.evidence()
    const edge = ref ? this.anchors.offscreen(ref) : null
    // Back where it settled before the wait ran out: the pending change is off too.
    clearTimeout(this.offTimer)
    if (edge === this.off) return
    if (edge) {
      // Only after it stays off for a while: passing scrolls are not an event.
      this.offTimer = window.setTimeout(() => {
        this.off = edge
        this.emit({ kind: 'evidence-offscreen', edge })
      }, OFFSCREEN_MS)
    } else if (this.off) {
      this.off = null
      this.emit({ kind: 'evidence-onscreen' })
    }
  }

  /** Hooks the selection of editors built since (the controller calls it after each render). */
  watch(views: CodeView[]) {
    for (const cv of views) {
      if (this.hooked.has(cv.editor)) continue
      this.hooked.add(cv.editor)
      const ed = cv.editor
      // 'api' is the app's own (focus view puts carets on finding lines): only the person's count.
      ed.onDidChangeCursorSelection((e) => e.source !== 'api' && this.onCode(ed, e.selection, e.source))
    }
  }

  private onCode(ed: monaco.editor.ICodeEditor, sel: monaco.editor.ISelection, source: string) {
    if (this.typing) return
    const end = { lineNumber: sel.endLineNumber, column: sel.endColumn }
    const next = this.codeIn(ed, sel, source, end)
    if (next === undefined) return
    this.endAt = () => {
      const p = ed.getScrolledVisiblePosition(end)
      const b = ed.getDomNode()?.getBoundingClientRect()
      return p && b ? { x: b.left + p.left, y: b.top + p.top, h: p.height } : null
    }
    this.rangeAt = () => {
      const model = ed.getModel()
      const node = ed.getDomNode()
      if (!model || !node) return null
      const box = node.getBoundingClientRect()
      const left = box.left + ed.getLayoutInfo().contentLeft
      const right = box.right
      const lastLine = end.column === 1 && end.lineNumber > sel.startLineNumber ? end.lineNumber - 1 : end.lineNumber
      const endColumn = lastLine === end.lineNumber ? end.column : model.getLineMaxColumn(lastLine)
      const row = (lineNumber: number, anchor: number, other: number) => {
        const a = ed.getScrolledVisiblePosition({ lineNumber, column: anchor })
        const b = ed.getScrolledVisiblePosition({ lineNumber, column: other })
        if (!a) return null
        // Wrapped endpoints on different visual rows share no segment on this row.
        const x = Math.max(left, Math.min(right, box.left + a.left))
        const edge = b?.top === a.top ? Math.max(left, Math.min(right, box.left + b.left)) : x
        return { x: Math.min(x, edge), y: box.top + a.top, w: Math.abs(edge - x), h: a.height }
      }
      const firstLine = sel.startLineNumber
      const first = row(firstLine, sel.startColumn, lastLine === firstLine ? endColumn : model.getLineMaxColumn(firstLine))
      const last = row(lastLine, endColumn, lastLine === firstLine ? sel.startColumn : 1)
      return first && last ? { first, last } : null
    }
    this.changed(next)
  }

  /** A code editor's selection as the cursor reads it (null: nothing selected; undefined: not a code view). `end` follows a
   *  clicked word to its end. */
  private codeIn(ed: monaco.editor.ICodeEditor, sel: monaco.editor.ISelection, source: string, end = { lineNumber: 0, column: 0 }): Selected | null | undefined {
    // Fresh mapping: the view objects are rebuilt each render. One editor shows two sides for a deleted file; take the first.
    const cv = this.host.codeViews().find((v) => v.editor === ed)
    const model = ed.getModel()
    if (!cv || !model) return undefined
    let next: Selected | null = null
    if (sel.isEmpty()) {
      // A click on a word (not a caret moved by keys): the word is what was pointed at.
      const w = source === 'mouse' ? model.getWordAtPosition({ lineNumber: sel.startLineNumber, column: sel.startColumn }) : null
      const line = cv.fromModel(sel.startLineNumber)
      if (w) end.column = w.endColumn
      if (w && line) next = { how: this.clicks >= 2 ? 'double' : 'click', text: w.word, where: 'code', path: cv.path, side: cv.side, line, endLine: line, col: w.startColumn, endCol: w.endColumn }
    } else {
      const excerpt = selectionExcerpt(withoutTitles(model.getValueInRange(sel)))
      const { text } = excerpt
      // A drag that ends at column 1 does not take that line.
      const last = sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber
      const line = fileLine(cv, sel.startLineNumber, 1)
      const endLine = fileLine(cv, last, -1)
      if (text.trim() && line && !cv.hides?.(sel.startLineNumber, last)) next = { how: this.clicks >= 2 && !/\s/.test(text.trim()) ? 'double' : 'drag', ...excerpt, where: 'code', path: cv.path, side: cv.side, line, endLine: Math.max(line, endLine ?? line), col: cv.fromModel(sel.startLineNumber) ? sel.startColumn : 1, endCol: last === sel.endLineNumber && cv.fromModel(last) ? sel.endColumn : model.getLineMaxColumn(cv.toModel(endLine ?? line) ?? last) }
    }
    return next
  }

  /** Text selected in a card or a walkthrough step (DOM text outside the editors and the inputs). */
  private onTextSelection() {
    const s = getSelection()
    const at = s?.anchorNode ? (s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode.parentElement) : null
    if (at?.closest('textarea, input') || inCode(at) || inCode(document.activeElement)) return
    const card = at?.closest<HTMLElement>('article.card')
    const step = at?.closest('[data-anchor^="walk."], .walk-note')
    const text = s && !s.isCollapsed && (card || step) ? s.toString().trim() : ''
    if (!text || (!card && !step)) {
      // Only a text selection is cleared here: a click into the editor collapses it too.
      if (this.seen && this.seen.where !== 'code') this.changed(null)
      return
    }
    const range = s!.getRangeAt(0).cloneRange()
    this.rangeAt = () => {
      const rects = [...range.getClientRects()].filter((r) => r.width > 0)
      const first = rects[0], last = rects.at(-1)
      return first && last ? { first: { x: first.left, y: first.top, w: first.width, h: first.height }, last: { x: last.left, y: last.top, w: last.width, h: last.height } } : null
    }
    this.endAt = () => {
      const rs = range.getClientRects()
      const r = rs[rs.length - 1]
      return r ? { x: r.right, y: r.top, h: r.height } : null
    }
    this.changed({ how: this.clicks >= 2 && !/\s/.test(text) ? 'double' : 'drag', where: card ? 'card' : 'step', ...(card ? { text: text.slice(0, TEXT_MAX), findingId: card.id.replace(/^card-/, '') } : selectionExcerpt(text)) })
  }

  dismissSelection() {
    clearTimeout(this.settleTimer)
    this.seen = null
    this.settle.change(null, now())
  }

  /** The end of the current selection on screen, for the ask offer beside it. */
  selectionEnd() {
    return this.seen ? (this.endAt?.() ?? null) : null
  }

  selectionEdges() {
    return this.seen ? this.rangeAt?.() : undefined
  }

  private onCopy(e: ClipboardEvent) {
    // In code, the selection of the editor copied from, which may not be the last one made; elsewhere the last one where that
    // is: not text of a comment box or of the page around the code.
    const el = e.target instanceof Element ? e.target : null
    const ed = inCode(el) ? this.host.codeViews().find((v) => v.editor.getDomNode()?.contains(el))?.editor : undefined
    const range = ed?.getSelection()
    const sel = inCode(el) ? ed && range && this.codeIn(ed, range, 'keyboard') : this.seen?.where === 'code' || el?.matches('textarea, input') ? null : this.seen
    if (sel && !this.typing) this.read({ kind: 'select', sel: { ...sel, how: 'copy' } })
  }

  /** The selection is gone with what it was in. */
  drop() {
    this.changed(null)
  }

  private changed(sel: Selected | null) {
    const was = this.seen
    this.seen = sel
    this.settle.change(sel, now())
    if (was && (!sel || selKey(sel) !== selKey(was))) this.host.selectionCleared(!sel)
    this.arm()
  }

  /** Waits for the selection to settle (pointer up, SETTLE_MS unchanged), then says it once. */
  private arm() {
    clearTimeout(this.settleTimer)
    const at = this.settle.dueAt()
    if (at === null) return
    this.settleTimer = window.setTimeout(() => {
      const sel = this.settle.take(now())
      if (sel && !this.typing) this.read({ kind: 'select', sel })
    }, Math.max(0, at - now()) + 1)
  }

  private onKey(e: KeyboardEvent) {
    if (['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'].includes(e.key)) return
    // Copying keeps what the cursor shows: it is about the same selection.
    if (modKey(e) && (e.key === 'c' || e.key === 'C')) return
    const t = e.target as HTMLElement
    if (e.shiftKey && inCode(t) && /^(Arrow|Home|End|Page)/.test(e.key)) return
    const typingHere = t.matches?.('textarea, input') && !t.classList.contains('inputarea')
    if (typingHere && !(e.key === 'Escape' || (modKey(e) && e.key === 'Enter'))) {
      this.typed()
    } else if (this.typing) {
      // Sent or cancelled: back after the same pause.
      clearTimeout(this.typingTimer)
      this.typingTimer = window.setTimeout(() => this.stopTyping(), TYPING_IDLE_MS)
    }
    this.onInput('key')
  }

  private typed() {
    if (!this.typing) {
      this.typing = true
      this.pr?.engage(now())
      this.emit({ kind: 'typing', on: true })
    }
    clearTimeout(this.typingTimer)
    this.typingTimer = window.setTimeout(() => this.stopTyping(), TYPING_IDLE_MS)
  }

  private stopTyping() {
    if (!this.typing) return
    this.typing = false
    this.emit({ kind: 'typing', on: false })
  }

  private onInput(kind: 'click' | 'key') {
    this.user(kind)
    this.activity()
  }

  private onScroll(e: Event) {
    const el = e.target as HTMLElement | Document
    if (el instanceof Element && el.closest('.ac-selection')) return
    const top = el instanceof HTMLElement ? el.scrollTop : document.scrollingElement?.scrollTop ?? 0
    const now = performance.now()
    const s = this.scroll
    if (now - s.at > SCROLL_BURST_GAP_MS || s.el !== el) this.user('scroll')
    else if (!s.fast && Math.abs(top - s.top) / Math.max(1, now - s.at) > FAST_PX_PER_MS) {
      s.fast = true
      this.emit({ kind: 'fast-scroll' })
      if (this.pr?.burst(now)) this.emit({ kind: 'skim' })
    }
    s.at = now
    s.top = top
    s.el = el
    clearTimeout(s.settle)
    s.settle = window.setTimeout(() => {
      s.fast = false
      this.emit({ kind: 'scroll-settled' })
    }, SCROLL_SETTLE_MS)
    this.activity()
  }

  private onMove(e: MouseEvent) {
    clearTimeout(this.restTimer)
    const { clientX: x, clientY: y, target } = e
    this.restTimer = window.setTimeout(() => {
      if (this.typing) return
      const el = target instanceof Element ? target : null
      const id = el?.closest<HTMLElement>('[data-anchor]')?.dataset.anchor
      // A button inside a bigger anchor (the card) is named by the innermost one.
      const at = id ? undefined : this.anchors.lineAt(x, y, el)
      const where = id ?? (at && `${at.side === 'old' ? 'old:' : ''}L${at.line}`)
      if (where === this.rested && at?.path === this.restedIn) return
      this.rested = where
      this.restedIn = at?.path
      if (!where) return // on nothing: the next snapshot names no target
      // Resting on code is reading; on a button or a header it is not.
      if (at) this.read({ kind: 'rest', target: where, at })
      else this.emit({ kind: 'rest', target: where })
    }, REST_MS)
  }

  /** Any key, click or scroll restarts the hesitation clock. */
  private activity() {
    for (const t of this.dwellTimers) clearTimeout(t)
    this.dwellTimers = DWELL_S.map((s) =>
      window.setTimeout(() => {
        if (this.dwellFired.has(s) || this.typing || !this.host.cardInView()) return
        this.dwellFired.add(s)
        this.emit({ kind: 'dwell', seconds: s })
      }, s * 1000)
    )
    for (const t of this.hunkTimers) clearTimeout(t)
    if (!this.pr) return
    this.pr.activity(now())
    this.hunkTimers = [...DWELL_S.map((s) => window.setTimeout(() => this.hunkDwell(s), s * 1000)), window.setTimeout(() => this.prefetch(), PREFETCH_S * 1000)]
    this.armIdle()
  }

  /** Something that shows the person reading: PR mode's idle clock starts over. */
  private read(e: CursorEvent) {
    this.pr?.engage(now())
    this.armIdle()
    this.emit(e)
  }

  private hunkDwell(seconds: number) {
    const h = this.typing ? undefined : this.host.codeInView?.()
    const e = h && this.pr?.hunkDwell(h, seconds)
    // Not reading by itself: someone who walked away leaves a hunk centered too.
    if (e) this.emit(e)
  }

  private prefetched = new Set<string>()
  /** The hunk in view now, unless it was already prefetched. */
  prefetch() {
    const h = this.typing ? undefined : this.host.codeInView?.()
    if (!h || this.prefetched.has(h.key)) return
    if (this.host.studying?.(h)) this.prefetched.add(h.key)
  }

  private armIdle() {
    clearTimeout(this.idleTimer)
    const pr = this.pr
    const at = pr?.nextIdleAt()
    if (!pr || at == null) return
    this.idleTimer = window.setTimeout(() => {
      for (const e of pr.idle(now())) this.emit(e)
      this.armIdle()
    }, Math.max(0, at - now()) + 1)
  }
}
