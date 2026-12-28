/** @jsxImportSource ../vendor/react */
// Moved code in the diff (src/moved.ts finds it): its blue lines and the title above each end, which goes to the other. The title is a line of the
// text itself (shownFile), there from the first draw, so it moves no code later. Monaco draws the removed lines of a unified view itself, without
// our decorations: those rows are marked in place.
import type { Hunk, Review } from '../src/format'
import { type End, type MoveEnd, moveEnds, withoutTitles } from '../src/moved'
import { locale, t } from '../src/i18n'
import * as monaco from '../vendor/monaco/monaco.js'
import { h, lineHeight, type Section, sections } from './diff'
import { diffEl, holdDiff, typography } from './main'
import { jumpToMoved } from './symbols'
import { type CSSProperties, Fragment } from '../vendor/react/react.js'
import { drawIn } from './ui'

let found: { hunks: (Hunk[] | undefined)[]; ends: Map<string, End[]> } | undefined
/** Looks through the files again only when a file's lines are other ones. Before their editors get their text, which has a line for each title. */
export function findMoved(r: Review) {
  if (found?.hunks.length === r.files.length && r.files.every((f, i) => f.hunks === found!.hunks[i])) return
  found = { hunks: r.files.map((f) => f.hunks), ends: moveEnds(r.files) }
  // A title that comes or goes above the code being read must not move it.
  if ([...sections].some(([path, s]) => s.moved && JSON.stringify(s.moved) !== JSON.stringify(endsIn(path)))) holdDiff()
}
const NONE: End[] = []
export const endsIn = (path: string) => found?.ends.get(path) ?? NONE
/** Whether the line is one that came along as it was. */
const same = (end: End, no: number | undefined) => !!no && no >= end.at.start && no <= end.at.end && !end.changed.includes(no)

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
    const mine = s.moved?.filter((e) => e.other.path === path)
    if (!mine?.length) return
    const of = (side: 'old' | 'new', nos: (number | undefined)[]) => new Set(nos.flatMap((no, i) => (mine.some((e) => e.side === side && same(e, no)) ? [i + 1] : [])))
    return { sides: s.sides, old: of('old', s.sides.oldNos), new: of('new', s.sides.newNos) }
  })
  if (kept) return
  kept = true
  // One service for every editor. Two empty texts are enough to reach it.
  const [original, modified] = ['', ''].map((text) => monaco.editor.createModel(text))
  const view = s.editor!.createViewModel({ original, modified }) as monaco.editor.IDiffEditorViewModel & { _diffProviderFactoryService: { createDiffProvider(options: unknown): DiffProvider } }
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

// A title in what the person copies is no code. Monaco fills the clipboard for a cut too, though nothing here can be cut.
for (const type of ['copy', 'cut'] as const) addEventListener(type, (e) => {
  const text = (e.target as Element | null)?.closest?.('.host') && e.clipboardData?.getData('text/plain')
  if (!text || withoutTitles(text) === text) return
  e.clipboardData!.clearData() // Monaco's copy with colours has it too
  e.clipboardData!.setData('text/plain', withoutTitles(text))
})
let codeOnly = false
/** The menu beside removed lines writes to the clipboard itself. One service for every editor. */
export function copyCodeOnly(ed: monaco.editor.ICodeEditor) {
  if (codeOnly) return
  codeOnly = true
  const { _clipboardService: service } = ed.getContribution('editor.contrib.copyPasteActionController') as unknown as { _clipboardService: { writeText(text: string, type?: string): Promise<void> } }
  const write = service.writeText.bind(service)
  Object.defineProperty(service, 'writeText', { value: async (text: string, type?: string) => { if (!text || withoutTitles(text)) await write(withoutTitles(text), type) } })
}

const labelId = (side: End['side'], at: MoveEnd) => `moved.${side}.${at.path}:${at.start}`
/** Lucide's icons (ISC). */
const icon = (d: string) => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
/** What stands above a block. The place is its one stop for the keyboard and all a screen reader hears; the button at the end does the same for the pointer. */
function Title({ side, at, other, count: [changed, all] }: End) {
  const [old, here] = [side === 'old', other.path === at.path]
  const back = old ? 'new' : 'old'
  const [dir, name] = here ? ['', 'L'] : [other.path.slice(0, other.path.lastIndexOf('/') + 1), other.path.slice(other.path.lastIndexOf('/') + 1)]
  const line = here ? String(other.start) : `:${other.start}`
  const full = t(old ? 'moved.to' : 'moved.from', { place: `${other.path}:${other.start}` })
  const go = () => jumpToMoved(other.path, back, other.start, labelId(back, other))
  return <>
    <span className="moved-icon" aria-hidden="true">{icon('M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4')}</span>
    {at.name && <b aria-hidden="true">{at.name}</b>}
    <span className="moved-what" aria-hidden="true"><span>{t(old ? (here ? 'moved.toHere' : 'moved.toFile') : here ? 'moved.fromHere' : 'moved.fromFile')}</span></span>
    {/* Where there is no room for the words, it says the way. */}
    <span className="moved-way" aria-hidden="true">{icon(old ? 'M5 12h14M12 5l7 7-7 7' : 'M19 12H5M12 19l-7-7 7-7')}</span>
    {/* Too long, it is cut in its middle: the folder first, then the name, never the line. */}
    <button type="button" className="moved-place" title={full} aria-label={full} data-anchor={labelId(side, at)} style={{ '--place': (name + line).length, '--digits': line.length } as CSSProperties} onClick={go}><span>{dir}</span><span>{name}</span><span>{line}</span></button>
    <span className="moved-count" aria-hidden="true"><span>{changed ? t('moved.changed', { changed, n: all }) : t('moved.same')}</span><span>{t('moved.short', { changed, n: all })}</span></span>
    <button type="button" className="moved-go" tabIndex={-1} aria-hidden="true" onClick={go}><span>{t(old ? 'moved.seeNew' : 'moved.seeOld')}</span>{icon('M7 7h10v10M7 17 17 7')}</button>
  </>
}

let observer: IntersectionObserver | undefined
/** Made at its first use: main.ts, which has `diffEl`, runs after this file. */
const near = () => observer ??= new IntersectionObserver((seen) => seen.some((x) => x.isIntersecting) && showMoves(), { root: diffEl, rootMargin: '100% 0px' })
/** Draws the moved blocks of the files that have their editor, each once it is a screen away: an opening waits for no other. Cheap when nothing changed. */
export function showMoves() {
  const focused = document.activeElement?.closest('.moved-title')?.querySelector<HTMLElement>('.moved-place')!.dataset.anchor
  const wait = [...sections.values()].filter((s) => {
    if (s.moves && (!s.moved?.length || [s.moved, s.sides, s.split, locale(), typography].some((x, i) => x !== s.moves!.key[i]))) (s.moves.clear(), s.moves = undefined)
    return s.editor && s.moved?.length && !s.moves
  })
  if (!wait.length) return
  const screen = diffEl.getBoundingClientRect()
  const boxes = wait.map((s) => s.section.getBoundingClientRect()) // before any is drawn, or each would be a layout of its own
  for (const [i, s] of wait.entries()) {
    if (!boxes[i].height || boxes[i].bottom < screen.top - screen.height || boxes[i].top > screen.bottom + screen.height) { near().observe(s.section); continue }
    near().unobserve(s.section)
    s.moves = { key: [s.moved, s.sides, s.split, locale(), typography], clear: draw(s, s.moved!) }
  }
  if (focused && document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
}

/** The title and the bar lie over both columns, as an editor's own layers end at its margin. So does the tint beside the lines in Unified, where the
 *  numbers of the other side would be. */
function draw(s: Section, ends: End[]) {
  const [orig, mod] = [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()]
  const deleted = s.section.classList.contains('deleted') // its old lines are in the modified editor (buildSides)
  const deco: Record<'old' | 'new', monaco.editor.IModelDeltaDecoration[]> = { old: [], new: [] }
  /** Unified, by model line of the old side: moved lines that Monaco draws. */
  const gone = new Set<number>()
  const layer = h('div', { class: `moved-layer${s.split ? ' split' : ''}`, style: `--row: ${lineHeight()}px` })
  const blocks = ends.flatMap((end) => {
    const on = end.side === 'old' && !deleted ? 'old' : 'new'
    const nos = on === 'old' ? s.sides.oldNos : s.sides.newNos
    const lines = nos.flatMap((no, i) => (no && no >= end.at.start && no <= end.at.end ? [i + 1] : []))
    if (!lines.length) return [] // in a row of formatting changes
    const kept = lines.filter((n) => same(end, nos[n - 1]))
    for (const n of kept) {
      deco[on].push({ range: new monaco.Range(n, 1, n, 1), options: { isWholeLine: true, className: 'moved-line', zIndex: -1, marginClassName: 'moved-line' } })
      if (on === 'old' && !s.split) gone.add(n)
    }
    return [{ end, on, ed: on === 'old' ? orig : mod, gone: on === 'old' && !s.split, first: lines[0] - 1, last: lines.at(-1)!, kept, top: 0 }]
  })
  // All of a file at once: each drawing of its own takes its time from an opening.
  drawIn(layer, blocks.map(({ end, on }) => <Fragment key={labelId(end.side, end.at)}><div className={`moved-beside ${on}`} /><div className={`moved-title ${on}`}><Title {...end} /></div><div className={`moved-bar ${on}`} /></Fragment>))
  const parts = blocks.map((x, i) => ({ ...x, beside: layer.children[i * 3] as HTMLElement, title: layer.children[i * 3 + 1] as HTMLElement, bar: layer.children[i * 3 + 2] as HTMLElement }))
  const scroll = () => {
    const [from, height] = [mod.getScrollTop(), mod.getLayoutInfo().height]
    layer.style.transform = `translateY(${-from}px)`
    // Out of sight it is no stop for Tab. Monaco puts the removed lines of Unified in their place with its first diff.
    for (const x of parts) x.title.style.visibility = x.bar.style.visibility = (x.gone && !s.diffed) ? 'hidden' : ''
    for (const x of parts) if (x.top + lineHeight() <= from || x.top >= from + height) x.title.style.visibility = 'hidden'
  }
  const { sides } = s
  const place = () => {
    if (s.sides !== sides || !orig.getModel() || !mod.getModel()) return // another text is on its way in, and with it another draw
    layer.style.setProperty('--old-w', `${orig.getLayoutInfo().width}px`)
    layer.style.setProperty('--new-x', `${mod.getLayoutInfo().contentLeft}px`)
    for (const x of parts) {
      const at = (n: number) => [x.ed.getTopForLineNumber(n), x.ed.getBottomForLineNumber(n)]
      const [top, bottom] = [at(x.first)[0], at(x.last)[1]]
      x.top = top
      x.title.style.top = x.bar.style.top = x.beside.style.top = `${top}px`
      x.bar.style.height = x.beside.style.height = `${bottom - top}px`
      // One element for a block: its lines changed on the way and the cards in it are the gaps.
      if (s.split) continue
      const spans: number[][] = []
      for (const [from, to] of x.kept.map(at)) if (spans.at(-1)?.[1] === from) spans.at(-1)![1] = to; else spans.push([from, to])
      x.beside.style.setProperty('--kept', `${spans.map(([a, b]) => `transparent ${a - top}px, var(--moved-tint) ${a - top}px ${b - top}px, transparent ${b - top}px`).join()}`)
    }
    scroll()
  }
  const marks = [orig.createDecorationsCollection(deco.old), mod.createDecorationsCollection(deco.new)]
  s.host.append(layer)
  const repaint = () => s.sides === sides && (markGone(s, gone), place())
  repaint()
  const heard = [mod.onDidChangeViewZones(repaint), orig.onDidChangeViewZones(place), s.editor!.onDidUpdateDiff(repaint), mod.onDidLayoutChange(place), mod.onDidContentSizeChange(place), mod.onDidScrollChange(scroll)]
  return () => {
    for (const x of heard) x.dispose()
    for (const mark of marks) mark.clear()
    layer.remove()
    markGone(s, new Set())
  }
}

/** The rows of each removed line of the unified view, by its line in the old side's model. Monaco makes one zone for each change with removed lines, in their order, with a row for each line, or more where it wraps. It makes them anew now and then. */
export function goneRows(s: Section): { line: number; rows: HTMLElement[] }[] {
  if (s.split) return []
  const zones = [...s.editor!.getModifiedEditor().getDomNode()!.querySelectorAll<HTMLElement>('.view-zones > .line-delete')]
  const changes = (s.editor!.getLineChanges() ?? []).filter((c) => c.originalEndLineNumber)
  if (zones.length !== changes.length) return [] // a newer diff is on its way, and with it new zones
  return zones.flatMap((zone, i) => {
    const { originalStartLineNumber: from, originalEndLineNumber: to } = changes[i]
    const rows = zone.querySelectorAll<HTMLElement>(':scope > .view-line')
    let row = 0
    return Array.from({ length: to - from + 1 }, (_, n) => {
      const mine: HTMLElement[] = []
      let rest = solid(s.models!.original.getLineContent(from + n)).length
      do {
        rest -= solid(rows[row]?.textContent ?? '').length
        if (rows[row]) mine.push(rows[row])
        row++
      } while (rest > 0 && row < rows.length)
      return { line: from + n, rows: mine }
    })
  })
}
function markGone(s: Section, lines: Set<number>) {
  const any = new Map<Element, boolean>()
  for (const { line, rows } of goneRows(s)) for (const row of rows) {
    row.classList.toggle('moved-line', lines.has(line))
    row.classList.toggle('moved-sign', s.sides.oldNos[line - 1] === 0)
    any.set(row.parentElement!, any.get(row.parentElement!) || lines.has(line))
  }
  for (const [zone, has] of any) zone.classList.toggle('has-moved', has)
}
const solid = (text: string) => text.replace(/\s/g, '')
