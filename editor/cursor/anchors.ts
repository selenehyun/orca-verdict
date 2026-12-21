// Where cue targets are on screen: `data-anchor` elements, code line ranges in the Monaco editors
// (getScrolledVisiblePosition, so editor scroll and view zones count), and the code view's edges.
// Watches scroll, resize and editor layout, and tells the controller when targets moved.
import type { AnchorRef, Side } from '../../src/cursor/cue'
import { edgeOf, linesRect, type Rect } from '../../src/cursor/geometry'
import * as monaco from '../../vendor/monaco/monaco.js'

/** One editor showing code the cursor may point at, with its model-line ↔ file-line mapping. */
export type CodeView = {
  path: string
  side: Side
  editor: monaco.editor.ICodeEditor
  toModel(line: number): number | undefined
  fromModel(modelLine: number): number | undefined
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
      return el ? toRect(el.getBoundingClientRect()) : null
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
