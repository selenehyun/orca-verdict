/** @jsxImportSource ../vendor/react */
// Moved code in the diff (src/moved.ts finds it): its quieter lines and the label at each end, which goes to the other. The label lies over the
// line's end, so it moves no code. Monaco draws the removed lines of a unified view itself, without our decorations: those rows are marked in place.
import { fileStatus, type Hunk, type Review } from '../src/format'
import { findMoves, type Move, type MoveEnd } from '../src/moved'
import { locale, t } from '../src/i18n'
import * as monaco from '../vendor/monaco/monaco.js'
import { h, lineHeight, type Section, sections } from './diff'
import { changedPlaces, review, typography } from './main'
import { jumpToMoved } from './symbols'
import { drawIn } from './ui'

/** One end of a block, in the file it is drawn in. */
type End = { side: 'old' | 'new'; at: MoveEnd; other: MoveEnd; same: Set<number> }
let found: { hunks: (Hunk[] | undefined)[]; ends: Map<string, End[]> } | undefined
const known = (r: Review) => found?.hunks.length === r.files.length && r.files.every((f, i) => f.hunks === found!.hunks[i])
/** By file; read again only when a file's lines are other ones. */
function endsOf(r: Review) {
  if (known(r)) return found!.ends
  const ends = new Map<string, End[]>()
  const add = (path: string, end: End) => ends.set(path, [...(ends.get(path) ?? []), end])
  for (const { from, to, same } of findMoves(r.files)) {
    add(from.path, { side: 'old', at: from, other: to, same: new Set(same.map(([old]) => old)) })
    add(to.path, { side: 'new', at: to, other: from, same: new Set(same.map(([, now]) => now)) })
  }
  found = { hunks: r.files.map((f) => f.hunks), ends }
  return ends
}

/** The lines of moves inside one file, as model lines: what Monaco may not take for lines that stayed. By the file's old side. */
const stays = new WeakMap<monaco.editor.ITextModel, () => { sides: Section['sides']; old: Set<number>; new: Set<number> } | undefined>()
type LineRange = { startLineNumber: number; endLineNumberExclusive: number }
type Span = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
type Changes = { changes: { original: LineRange; modified: LineRange; innerChanges?: { originalRange: Span; modifiedRange: Span }[] }[] }
type DiffProvider = { computeDiff(original: monaco.editor.ITextModel, modified: monaco.editor.ITextModel, options: unknown, token: unknown): Promise<Changes> }
let kept = false
/** Our texts leave out the code between the hunks, so Monaco takes a block that moved past it for unchanged, and the lines around it for new. Where
 *  that happens it compares once more, with a mark on each line that keeps the moved ones and the hunks apart. Before the editor gets its texts. */
export function keepMoves(s: Section, path: string) {
  stays.set(s.models!.original, () => {
    const mine = review && endsOf(review).get(path)?.filter((e) => e.other.path === path)
    if (!mine?.length) return
    const of = (side: 'old' | 'new', nos: (number | undefined)[]) => new Set(nos.flatMap((no, i) => (no !== undefined && mine.some((e) => e.side === side && e.same.has(no)) ? [i + 1] : [])))
    return { sides: s.sides, old: of('old', s.sides.oldNos), new: of('new', s.sides.newNos) }
  })
  if (kept) return
  kept = true
  // One service for every editor. Two empty texts are enough to reach it.
  const [original, modified] = ['', ''].map((text) => monaco.editor.createModel(text))
  const view = s.editor!.createViewModel({ original, modified }) as monaco.IDisposable & { _diffProviderFactoryService: { createDiffProvider(options: unknown): DiffProvider } }
  const service = view._diffProviderFactoryService
  for (const x of [view, original, modified]) x.dispose()
  const create = service.createDiffProvider.bind(service)
  // Defined, not assigned: the service is a proxy that hands out the function it gave before.
  Object.defineProperty(service, 'createDiffProvider', { value: (options: unknown) => {
    const provider = create(options)
    const compute = provider.computeDiff.bind(provider)
    provider.computeDiff = async (original, modified, options, token) => {
      const found = await compute(original, modified, options, token)
      const moved = stays.get(original)?.()
      const within = (lines: Set<number>, side: 'original' | 'modified') => [...lines].every((n) => found.changes.some((c) => n >= c[side].startLineNumber && n < c[side].endLineNumberExclusive))
      if (!moved || original.isDisposed() || modified.isDisposed() || (within(moved.old, 'original') && within(moved.new, 'modified'))) return found
      const marked = (model: monaco.editor.ITextModel, moved: Set<number>, nos: (number | undefined)[], mark: string) => {
        let hunk = 0
        return monaco.editor.createModel(model.getValue().split('\n').map((line, i) => {
          if (nos[i] === undefined) hunk++ // its header
          return `${line}${moved.has(i + 1) ? mark : String.fromCharCode(0xe010 + hunk % 0x1800)}`
        }).join('\n'))
      }
      const [a, b] = [marked(original, moved.old, moved.sides.oldNos, '\ue000'), marked(modified, moved.new, moved.sides.newNos, '\ue001')]
      const again = await compute(a, b, options, token).finally(() => [a, b].forEach((x) => x.dispose()))
      if (original.isDisposed() || modified.isDisposed()) return found
      // The marks stand at the lines' ends: without them a line is one shorter.
      const cut = (model: monaco.editor.ITextModel, span: Span) => Object.assign(span, {
        startColumn: Math.min(span.startColumn, model.getLineMaxColumn(span.startLineNumber)), endColumn: Math.min(span.endColumn, model.getLineMaxColumn(span.endLineNumber))
      })
      const empty = (span: Span) => span.startLineNumber === span.endLineNumber && span.startColumn === span.endColumn
      for (const change of again.changes) change.innerChanges = change.innerChanges?.filter(({ originalRange, modifiedRange }) => !empty(cut(original, originalRange)) || !empty(cut(modified, modifiedRange)))
      return again
    }
    return provider
  } })
}

const labelId = (side: End['side'], at: MoveEnd) => `moved.${side}.${at.path}:${at.start}`
function Label({ side, at, other }: End) {
  const place = (shown: string) => t(side === 'old' ? 'moved.to' : 'moved.from', { place: shown })
  const full = place(`${other.path}:${other.start}`)
  const back = side === 'old' ? 'new' : 'old'
  return <button type="button" className="moved-label" title={full} aria-label={full} data-anchor={labelId(side, at)} onMouseDown={(e) => e.stopPropagation()}
    onClick={() => jumpToMoved(other.path, back, other.start, labelId(back, other))}>
    <span>{other.path === at.path ? place(`L${other.start}`) : full}</span>
    {/* Lucide's arrow icons (ISC), where there is no room for words. */}
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={side === 'old' ? 'M5 12h14M12 5l7 7-7 7' : 'M19 12H5M12 19l-7-7 7-7'} /></svg>
  </button>
}

const pen = document.createElement('canvas').getContext('2d')!
let font: typeof typography | undefined
/** How wide a line's code is, off screen too. */
function wide(text: string) {
  if (font !== typography) { // once: a read of the page's style lays it out
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(document.querySelector('.host .view-lines') ?? document.body)
    pen.font = `${fontWeight} ${fontSize} ${fontFamily}` // `font` itself is empty with ligatures off
    font = typography
  }
  return pen.measureText(text.replaceAll('\t', '    ')).width
}
/** The line of the block for its label: one of the first with room for it beside the code, else the shortest of those. */
function lineFor(model: monaco.editor.ITextModel, lines: number[], taken: Set<number>, ed: monaco.editor.ICodeEditor, label: string) {
  const room = ed.getLayoutInfo().contentWidth - wide(label)
  const free = lines.filter((n) => !taken.has(n)).slice(0, 8).map((n) => ({ n, px: wide(model.getLineContent(n)) }))
  return free.find(({ px }) => px <= room) ?? free.sort((a, b) => a.px - b.px)[0]
}

/** Smallest part of a label: enough to press. Under `WORDS` it shows an arrow in place of its text. */
const LEAST = 24
const WORDS = 72
/** Lines of a change that are looked through in a few ms. More wait until the code is drawn: Monaco's own colours come after that too. */
const QUICK = 5000
let later = 0
/** Draws the moved blocks of every file that has its editor. Cheap when nothing changed. */
export function showMoves() {
  if (!review) return
  clearTimeout(later)
  if (!known(review) && review.files.reduce((sum, f) => sum + (f.hunks ?? []).reduce((n, h) => n + h.lines.length, 0), 0) > QUICK) {
    return void (later = window.setTimeout(() => review && (endsOf(review), showMoves())))
  }
  const ends = endsOf(review)
  const behavior = changedPlaces()
  for (const [path, s] of sections) {
    const mine = ends.get(path) ?? []
    if (!s.editor || !s.models || (!mine.length && !s.moves)) continue
    const taken = behavior.filter((p) => p.path === path).map((p) => `${p.side}:${p.line}`)
    const key = [mine, s.sides, s.split, locale(), typography, taken.join(), s.editor.getModifiedEditor().getLayoutInfo().contentWidth]
    if (s.moves?.key.every((x, i) => x === key[i])) continue
    s.moves?.clear()
    s.moves = mine.length ? { key, ...draw(s, mine, new Set(taken)) } : undefined
  }
}

function draw(s: Section, ends: End[], taken: Set<string>): { clear(): void; repaint(): void } {
  const [orig, mod] = [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()]
  const deleted = s.section.classList.contains('deleted') // its old lines are in the modified editor (buildSides)
  const deco: Record<'old' | 'new', monaco.editor.IModelDeltaDecoration[]> = { old: [], new: [] }
  const widgets: { editor: monaco.editor.ICodeEditor; widget: monaco.editor.IContentWidget }[] = []
  /** Unified, by model line of the old side: moved lines that Monaco draws, and labels there. */
  const gone = { lines: new Set<number>(), labels: new Map<number, { box: HTMLElement; px: number }>() }
  for (const end of ends) {
    const on = end.side === 'old' && !deleted ? 'old' : 'new'
    const [editor, model, nos] = on === 'old' ? [orig, s.models!.original, s.sides.oldNos] : [mod, s.models!.modified, s.sides.newNos]
    const lines = nos.flatMap((no, i) => (no !== undefined && no >= end.at.start && no <= end.at.end ? [i + 1] : []))
    for (const n of lines) {
      const same = end.same.has(nos[n - 1]!)
      deco[on].push({ range: new monaco.Range(n, 1, n, 1), options: { isWholeLine: true, className: same ? 'moved-line' : undefined, zIndex: -1, marginClassName: 'moved-edge' } })
      if (same && on === 'old' && !s.split) gone.lines.add(n)
    }
    const box = h('div', { class: 'moved-at', style: `--lift: ${(lineHeight() - LEAST) / 2}px` })
    drawIn(box, <Label {...end} />)
    const at = lineFor(model, lines, new Set(lines.filter((n) => taken.has(`${end.side}:${nos[n - 1]}`))), on === 'old' && !s.split ? mod : editor, box.textContent!)
    if (!at) continue
    box.dataset.line = String(nos[at.n - 1])
    if (on === 'old' && !s.split) {
      gone.labels.set(at.n, { box, px: at.px })
      continue
    }
    const position = { lineNumber: at.n, column: model.getLineMaxColumn(at.n) }
    const widget: monaco.editor.IContentWidget = {
      getId: () => labelId(end.side, end.at), getDomNode: () => box,
      getPosition: () => {
        // By the width measured, not by getScrolledVisiblePosition: that lays the page out, 2 ms for each block of an opening.
        const { contentWidth } = editor.getLayoutInfo()
        const room = contentWidth - (typography.wordWrap === 'on' ? at.px % contentWidth : at.px - editor.getScrollLeft()) - 4
        box.style.marginLeft = `${Math.min(0, room - LEAST)}px`
        box.classList.toggle('moved-tight', room < WORDS)
        ;(box.firstElementChild as HTMLElement).style.maxWidth = `${Math.max(LEAST, room)}px` // Monaco sets the box's own
        return { position, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] }
      }
    }
    editor.addContentWidget(widget)
    widgets.push({ editor, widget })
  }
  const marks = [orig.createDecorationsCollection(deco.old), mod.createDecorationsCollection(deco.new)]
  const repaint = () => markGone(s, gone)
  repaint()
  return {
    repaint,
    clear: () => {
      for (const { editor, widget } of widgets) editor.removeContentWidget(widget)
      for (const mark of marks) mark.clear()
      for (const { box } of gone.labels.values()) box.remove()
      gone.lines.clear()
      gone.labels.clear()
      repaint()
    }
  }
}

/** Monaco makes one zone for each change with removed lines, in their order, with a row for each line, or more where it wraps. It makes them anew now and then. */
function markGone(s: Section, { lines, labels }: { lines: Set<number>; labels: Map<number, { box: HTMLElement; px: number }> }) {
  if (s.split) return
  const zones = [...s.editor!.getModifiedEditor().getDomNode()!.querySelectorAll<HTMLElement>('.view-zones > .line-delete')]
  const changes = (s.editor!.getLineChanges() ?? []).filter((c) => c.originalEndLineNumber)
  if (zones.length !== changes.length) return // a newer diff is on its way, and with it new zones
  const focused = document.activeElement
  for (const [i, zone] of zones.entries()) {
    const { originalStartLineNumber: from, originalEndLineNumber: to } = changes[i]
    const rows = [...zone.querySelectorAll<HTMLElement>(':scope > .view-line')]
    let row = 0
    let any = false
    for (let n = from; n <= to; n++) {
      let rest = solid(s.models!.original.getLineContent(n)).length
      const first = row
      do {
        rest -= solid(rows[row]?.textContent ?? '').length
        rows[row]?.classList.toggle('moved-line', lines.has(n))
        row++
      } while (rest > 0 && row < rows.length)
      any ||= lines.has(n)
      const label = labels.get(n)
      const last = rows[row - 1]
      if (!label || !last) continue
      label.box.style.top = last.style.top
      const left = row - first > 1 ? `var(--zone-w) - ${LEAST}px` : `min(${label.px}px, var(--zone-w) - ${LEAST}px)`
      label.box.style.left = `calc(${left})`
      label.box.style.maxWidth = `calc(var(--zone-w) - (${left}))`
      label.box.classList.toggle('moved-tight', row - first > 1 || s.editor!.getModifiedEditor().getLayoutInfo().contentWidth - label.px < WORDS)
      if (label.box.parentElement !== zone) zone.append(label.box)
    }
    zone.classList.toggle('has-moved', any)
    // The code Monaco repeats there is hidden from screen readers (exposeZones), a label in it is not.
    if (!zone.querySelector('.moved-at')) continue
    zone.removeAttribute('aria-hidden')
    for (const x of rows) x.setAttribute('aria-hidden', 'true')
  }
  if (focused?.isConnected && document.activeElement !== focused && focused instanceof HTMLElement) focused.focus({ preventScroll: true })
}
const solid = (text: string) => text.replace(/\s/g, '')
