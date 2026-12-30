/** @jsxImportSource ../vendor/react */
// Moved code in the diff (src/moved.ts finds it): its blue lines and the title above each end, which goes to the other. The title is a line of the
// text itself (shownFile), there from the first draw, so it moves no code later. So is each line that was dropped on the way, at the new place: a
// line of the old side's text, which the diff puts where it was (keepMoves). Monaco draws the removed lines of a unified view itself, without
// our decorations: those rows are marked in place.
import type { Hunk, Review } from '../src/format'
import { codeOf, type End, type EndLook, type MoveEnd, moveEnds, type Part, partsAt, sizeOf, type Step, tally, TITLE, withoutTitles } from '../src/moved'
import { locale, t } from '../src/i18n'
import * as monaco from '../vendor/monaco/monaco.js'
import { foldsOf, h, lineHeight, type Section, sections } from './diff'
import { turnMove } from './forms'
import { diffEl, focusMode, foldMoves, holdDiff, markLine, typography, usedFeatureGuide } from './main'
import { jumpToMoved } from './symbols'
import { type CSSProperties, Fragment } from '../vendor/react/react.js'
import { apart, broke, drawSlot, dropSlot } from './review-root'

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

/** By the file's old side, as model lines: those of moves inside one file, which Monaco may not take for lines that stayed, and the parts to
 *  compare one by one, for the dropped lines. */
type Kept = { sides: Pick<Section['sides'], 'oldNos' | 'newNos'>; old: Set<number>; new: Set<number> }
const stays = new WeakMap<monaco.editor.ITextModel, () => (Kept & { parts: Part[] }) | undefined>()
type LineRange = { startLineNumber: number; endLineNumberExclusive: number }
type Span = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
type Change = { original: LineRange; modified: LineRange; innerChanges?: { originalRange: Span; modifiedRange: Span }[] }
type Changes = { identical: boolean; quitEarly: boolean; changes: Change[]; moves: unknown[] }
/** Monaco's own classes, which its public API does not have. */
type Classes = { Lines: new (from: number, end: number) => LineRange; Inner: new (original: Span, modified: Span) => { originalRange: Span; modifiedRange: Span }; Change: new (original: LineRange, modified: LineRange, inner?: Change['innerChanges']) => Change }
let classes: Promise<Classes> | undefined
/** Kept for every file, they must not end with the one that asked first. */
const NEVER = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }
type DiffProvider = { computeDiff(original: monaco.editor.ITextModel, modified: monaco.editor.ITextModel, options: unknown, token: unknown): Promise<Changes> }
let kept = false
/** Our texts leave out the code between the hunks, so Monaco takes a block that moved past it for unchanged, and the lines around it for new. Where
 *  that happens it compares once more, with a mark on each line that keeps the moved ones and the hunks apart. A file with dropped lines is compared in parts, so that they stay in their place.
 *  Before the editor gets its texts. */
export function keepMoves(s: Section, path: string) {
  stays.set(s.models!.original, () => {
    const mine = s.moved?.filter((e) => e.other.path === path)
    if (!mine?.length && !s.sides.dropped.length) return
    const of = (side: 'old' | 'new', nos: (number | undefined)[]) => new Set(nos.flatMap((no, i) => (mine!.some((e) => e.side === side && same(e, no)) ? [i + 1] : [])))
    return { sides: s.sides, old: of('old', s.sides.oldNos), new: of('new', s.sides.newNos), parts: s.sides.dropped.length ? partsAt(s.sides, s.moved!) : [] }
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
    const disposed = (original: monaco.editor.ITextModel, modified: monaco.editor.ITextModel) => original.isDisposed() || modified.isDisposed()
    const unavailable = { identical: false, quitEarly: true, changes: [], moves: [] }
    const compare = async (original: monaco.editor.ITextModel, modified: monaco.editor.ITextModel, options: unknown, token: unknown, moved: Kept | undefined) => {
      const found = await compute(original, modified, options, token)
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
    const texts = async <T,>(lines: string[][], then: (original: monaco.editor.ITextModel, modified: monaco.editor.ITextModel) => Promise<T>) => {
      const [a, b] = lines.map((text) => monaco.editor.createModel(text.join('\n')))
      return then(a, b).finally(() => [a, b].forEach((x) => x.dispose()))
    }
    const compareTexts: DiffProvider['computeDiff'] = async (original, modified, options, token) => {
      const moved = stays.get(original)?.()
      const [was, now] = [original.getLinesContent(), modified.getLinesContent()]
      if (!moved?.parts.length || was.length !== moved.sides.oldNos.length || now.length !== moved.sides.newNos.length) return compare(original, modified, options, token, moved)
      // Without its parts a dropped line can stand higher up. Without a diff no removed line shows at all.
      return inParts(original, modified, was, now, options, token, moved).catch((e: unknown) => {
        if (disposed(original, modified)) return unavailable
        console.warn('moved code not compared in parts', e)
        classes = undefined
        return compare(original, modified, options, token, moved)
      })
    }
    // Monaco shows every answer, and folds by it, also when the texts changed since it asked. Such an answer never leaves here: Monaco asks
    // again after each change. The answer for the texts of now goes in next, and leaves folded only what is folded at this moment (updateEditor).
    provider.computeDiff = async (original, modified, options, token) => {
      const gone = () => disposed(original, modified)
      if (gone()) return unavailable
      const asked = [original.getVersionId(), modified.getVersionId()]
      const found = await compareTexts(original, modified, options, token).catch((error: unknown) => {
        if (gone()) return unavailable
        throw error
      })
      if (gone()) return unavailable
      if (original.getVersionId() !== asked[0] || modified.getVersionId() !== asked[1]) return new Promise(() => {})
      const s = [...sections.values()].find((x) => x.models?.original === original)
      if (s?.diffed && focusMode && !s.refold) s.folds = foldsOf(s.editor!)
      return found
    }
    const inParts = async (original: monaco.editor.ITextModel, modified: monaco.editor.ITextModel, was: string[], now: string[], options: unknown, token: unknown, moved: Kept & { parts: Part[] }): Promise<Changes> => {
      const { Lines, Inner, Change } = await (classes ??= texts([['a'], ['b']], (a, b) => compute(a, b, { ignoreTrimWhitespace: false, maxComputationTimeMs: 0, computeMoves: false }, NEVER)).then(({ changes: [change] }) => ({
        Lines: change.original.constructor as Classes['Lines'], Change: change.constructor as Classes['Change'], Inner: change.innerChanges![0].constructor as Classes['Inner']
      })))
      let quitEarly = false
      const all = await Promise.all(moved.parts.map(async ({ old: [o, oldEnd], new: [n, newEnd], step }): Promise<Change[]> => {
        if (o === oldEnd || n === newEnd) return [new Change(new Lines(o, oldEnd), new Lines(n, newEnd))]
        const [gone, came] = [was.slice(o - 1, oldEnd - 1), now.slice(n - 1, newEnd - 1)]
        const within = (lines: Set<number>, from: number, end: number) => new Set([...lines].filter((line) => line >= from && line < end).map((line) => line - from + 1))
        const part = { sides: { oldNos: moved.sides.oldNos.slice(o - 1, oldEnd - 1), newNos: moved.sides.newNos.slice(n - 1, newEnd - 1) }, old: within(moved.old, o, oldEnd), new: within(moved.new, n, newEnd) }
        const found = await texts([gone, came], (a, b) => compare(a, b, options, token, part))
        // Monaco says this too of a comparison it did not make. It leaves out white space at a line's ends.
        if (!found.changes.length && (gone.length !== came.length || gone.some((x, i) => x.trim() !== came[i].trim()))) throw new Error('no answer')
        quitEarly ||= found.quitEarly
        const down = (x: Span, by: number) => new monaco.Range(x.startLineNumber + by - 1, x.startColumn, x.endLineNumber + by - 1, x.endColumn) as monaco.Range & Span
        const inner = (change: Change) => change.innerChanges?.map((x) => new Inner(down(x.originalRange, o), down(x.modifiedRange, n)))
        if (step) return [new Change(new Lines(o, oldEnd), new Lines(n, newEnd), found.changes.flatMap((x) => inner(x) ?? []))]
        const lines = (x: LineRange, by: number) => new Lines(x.startLineNumber + by - 1, x.endLineNumberExclusive + by - 1)
        return found.changes.map((x) => new Change(lines(x.original, o), lines(x.modified, n), inner(x)))
      }))
      const changes = all.flat()
      // Monaco finds an overlap only later, where nothing can catch it.
      if (changes.some((x, i) => i && (['original', 'modified'] as const).some((side) => x[side].startLineNumber < changes[i - 1][side].endLineNumberExclusive))) throw new Error('overlapping parts')
      return { identical: false, quitEarly, changes, moves: [] }
    }
    return provider
  } })
}

/** The numbers of a side for `codeOf`: a line hidden as formatting has no number on the old side, and is code all the same. */
export function codeNos({ sides: { oldNos, newNos, pairs } }: Section, old: boolean) {
  if (!old) return newNos
  const stayed = new Set(pairs.filter(([, n]) => newNos[n - 1] !== 0).map(([o]) => o))
  return oldNos.map((no, i) => (no === 0 && stayed.has(i + 1) ? undefined : no))
}
/** What is selected in a code editor, without what is no line of its file. */
export function codeIn(ed: monaco.editor.ICodeEditor, sel: Span) {
  const model = ed.getModel()!
  const s = [...sections.values()].find((x) => x.models?.original === model || x.models?.modified === model)
  const nos = s && codeNos(s, s.models!.original === model)
  return nos?.includes(0) ? codeOf(model.getLinesContent(), nos, sel) : model.getValueInRange(sel)
}
// A title or a dropped line in what the person copies is no code of the file. Monaco fills the clipboard for a cut too, though nothing here can be cut.
for (const type of ['copy', 'cut'] as const) addEventListener(type, (e) => {
  const host = (e.target as Element | null)?.closest?.('.host')
  const s = host && e.clipboardData?.getData('text/plain') ? [...sections.values()].find((x) => x.host === host) : undefined
  const ed = s?.editor && [s.editor.getOriginalEditor(), s.editor.getModifiedEditor()].find((x) => x.hasTextFocus())
  const nos = ed && codeNos(s!, ed.getModel() === s!.models!.original)
  // Without a selection Monaco copies the whole line.
  const sels = ed?.getSelections()?.map((x): Span => (x.isEmpty() ? { startLineNumber: x.startLineNumber, startColumn: 1, endLineNumber: x.startLineNumber + 1, endColumn: 1 } : x))
  if (!nos || !sels?.some((x) => nos.slice(x.startLineNumber - 1, x.endLineNumber).includes(0))) return
  e.clipboardData!.clearData() // Monaco's copy with colours has it too
  e.clipboardData!.setData('text/plain', sels.map((x) => codeIn(ed!, x)).join('\n'))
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

export const labelId = (side: End['side'], at: MoveEnd) => `moved.${side}.${at.path}:${at.start}`
/** Lucide's icons (ISC). */
const icon = (d: string) => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
const UNFOLD = 'M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2M15 19l-3 3-3-3M15 5l-3-3-3 3', FOLD = 'M12 22v-6m0-8V2M4 12H2m8 0H8m8 0h-2m8 0h-2m-5 7-3-3-3 3m6-14-3 3-3-3'
const changesId = (side: End['side'], at: MoveEnd) => `${labelId(side, at)}.changes`
/** The spot of each move the person went to last, for both of its ends. */
const seen = new WeakMap<Step[], number>()
/** To the next spot that changed on the way. The old place has no line for one where lines only came: then the new place shows them. */
function goToChange({ side, at, other, steps }: End) {
  const next = seen.has(steps) ? (seen.get(steps)! + 1) % steps.length : 0
  seen.set(steps, next)
  const step = steps[next]
  const here = side === 'new' || step.old.length > 0
  const [end, on] = here ? [at, side] : [other, 'new' as const]
  jumpToMoved(end.path, on, on === 'old' ? step.old[0].no : step.above, changesId(on, end), ({ s, m, old }) => {
    const gone = on === 'new' && !step.new.length ? s.sides.dropped.filter((x) => x.at[1] <= m).at(-1) : undefined
    const [from, size] = gone ? [gone.at[0], gone.size] : [m, 1]
    if ((gone || old) && !s.split) light({ rows: { s, from, end: from + size } })
    else markLine(gone || old ? s.editor!.getOriginalEditor() : s.editor!.getModifiedEditor(), from, size)
  })
}
const movedButton = (id: string) => document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`)
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

type TravelRow = { top: number; height: number; text: string }
const mix = (from: number, to: number, part: number) => from + (to - from) * part
const ease = (part: number) => part * part * (3 - 2 * part)

const nativeRow = '.view-line, .line-numbers, .view-overlays > div, .margin-view-overlays > div'
/** Keep visible Monaco rows in their existing style hierarchy, without cloning the rest of the viewport per strip. */
function pictureOfRows(host: HTMLElement, min: number, max: number, whole = false) {
  const rows = new Set(host.querySelectorAll(nativeRow))
  type Piece = { node: Node; box?: DOMRect; children: Piece[] }
  const capture = (node: Node): Piece | undefined => {
    if (node instanceof Element && node.matches('.native-edit-context, textarea, .cursors-layer')) return
    const box = node instanceof Element && rows.has(node) ? node.getBoundingClientRect() : undefined
    if (box && (box.bottom <= min || box.top >= max)) return
    const copy = node.cloneNode()
    if (copy instanceof Element) {
      copy.removeAttribute('id')
      copy.removeAttribute('data-anchor')
    }
    const children = Array.from(node.childNodes, capture).filter(piece => piece !== undefined)
    if (whole) for (const child of children) copy.appendChild(child.node)
    return { node: copy, box, children }
  }
  const picture = capture(host)!
  const slice = (piece: Piece, from: number, to: number): Node | undefined => {
    if (piece.box && (piece.box.bottom <= from || piece.box.top >= to)) return
    const copy = piece.node.cloneNode()
    for (const part of piece.children) {
      const child = slice(part, from, to)
      if (child) copy.appendChild(child)
    }
    return copy
  }
  return (from = min, to = max) => (whole ? picture.node : slice(picture, from, to)) as HTMLElement
}

function travelPicture(title: HTMLElement, host: HTMLElement) {
  const rect = title.getBoundingClientRect()
  const bounds = host.getBoundingClientRect()
  const height = parseFloat(title.style.getPropertyValue('--block'))
  const original = title.matches('.split > .old')
  const rows = [...host.querySelectorAll<HTMLElement>(`${original ? '.editor.original' : '.editor.modified'} .view-line`)].flatMap(node => {
    const box = node.getBoundingClientRect()
    if (!node.checkVisibility({ visibilityProperty: true }) || box.top < rect.bottom - 0.5 || box.top >= rect.top + height - 0.5) return []
    return [{ top: box.top - rect.top, height: box.height, text: node.textContent ?? '' }]
  }).sort((a, b) => a.top - b.top)
  // shortcut: clip native physical rows only when every pixel row is accounted for, use model/view row identities for zones and mixed line heights.
  let top = rect.height
  for (const row of rows) {
    if (Math.abs(row.top - top) > 0.5 || !row.height) return
    top += row.height
  }
  if (Math.abs(top - height) > 0.5 || rows.length > 24 || rect.top + height > bounds.bottom + 0.5) return
  const clone = pictureOfRows(host, rect.top, rect.top + height)
  const strip = (row: Pick<TravelRow, 'top' | 'height'>) => {
    const piece = h('div', { class: 'moved-strip' })
    const inner = clone(rect.top + row.top, rect.top + row.top + row.height)
    Object.assign(inner.style, {
      left: `${bounds.left - rect.left}px`, top: `${bounds.top - rect.top - row.top}px`,
      width: `${bounds.width}px`, height: `${bounds.height}px`
    })
    piece.style.height = `${row.height}px`
    piece.style.width = `${rect.width}px`
    piece.append(inner)
    return piece
  }
  return { rect, height, rows, strip }
}

/** Matched physical lines retain one strip; insertions and removals get their own height. */
function pairTravelRows(before: TravelRow[], after: TravelRow[]) {
  const lengths = Array.from({ length: before.length + 1 }, () => new Uint8Array(after.length + 1))
  for (let a = before.length - 1; a >= 0; a--) for (let b = after.length - 1; b >= 0; b--) {
    lengths[a][b] = before[a].text === after[b].text ? 1 + lengths[a + 1][b + 1] : Math.max(lengths[a + 1][b], lengths[a][b + 1])
  }
  const pairs: { before?: TravelRow; after?: TravelRow }[] = []
  for (let a = 0, b = 0; a < before.length || b < after.length;) {
    if (a < before.length && b < after.length && before[a].text === after[b].text) pairs.push({ before: before[a++], after: after[b++] })
    else if (a < before.length && (b === after.length || lengths[a + 1][b] >= lengths[a][b + 1])) pairs.push({ before: before[a++] })
    else pairs.push({ after: after[b++] })
  }
  const bands: typeof pairs = []
  for (const pair of pairs) {
    const last = bands.at(-1)
    if (last?.before && last.after && pair.before && pair.after) {
      last.before = { ...last.before, height: last.before.height + pair.before.height }
      last.after = { ...last.after, height: last.after.height + pair.after.height }
    } else bands.push(pair)
  }
  return bands
}

function morph(source: HTMLElement, target: string, end: End) {
  if (lessMotion()) return
  // shortcut: large or heavily edited blocks use whole-block travel until strips can be reused without cloning host layers.
  const pane = diffEl.getBoundingClientRect()
  const host = source.closest<HTMLElement>('.host')!
  const rect = source.getBoundingClientRect()
  if (end.at.end - end.at.start >= 18 || end.other.end - end.other.start >= 18 || end.steps.length > 4
      || rect.top < pane.top || rect.top + parseFloat(source.style.getPropertyValue('--block')) > pane.bottom) return
  const before = travelPicture(source, host)
  if (!before) return

  const layer = h('div', { class: 'moved-flight moved-morph', 'aria-hidden': 'true' })
  const ground = h('div', { class: 'moved-travel-ground', 'aria-hidden': 'true' })
  // Keep the source context opaque while the destination editor opens and settles.
  const context = h('div', { class: 'moved-context', 'aria-hidden': 'true' })
  const wash = h('div', { class: 'moved-context-wash', 'aria-hidden': 'true' })
  for (const section of sections.values()) {
    for (const node of [section.host, section.head]) {
      const r = node.getBoundingClientRect()
      if (r.bottom <= pane.top || r.top >= pane.bottom || !r.height) continue
      const copy = pictureOfRows(node, pane.top, pane.bottom, true)()
      Object.assign(copy.style, { position: 'absolute', left: `${r.left - pane.left}px`, top: `${r.top - pane.top}px`, width: `${r.width}px`, height: `${r.height}px` })
      context.append(copy)
    }
  }
  Object.assign(context.style, { left: `${pane.left}px`, top: `${pane.top}px`, width: `${pane.width}px`, height: `${pane.height}px` })
  const place = (node: HTMLElement, x: number, y: number, width: number, height: number) =>
    Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` })
  const clonedGround = ground.cloneNode() as HTMLElement
  clonedGround.style.position = 'absolute'
  place(clonedGround, rect.left - pane.left, rect.top - pane.top, rect.width, before.height)
  place(wash, pane.left, pane.top, pane.width, pane.height)
  place(layer, rect.left, rect.top, rect.width, before.height)
  // Dialogs toggle inert on body children. Keep the copies inert within their own container.
  layer.inert = context.inert = true
  const overlay = h('div', { 'aria-hidden': 'true', style: 'position:fixed' }, wash, context, ground, layer)
  return {
    screenTop: rect.top,
    cover: () => document.body.append(overlay),
    prepare(section: Section) {
      const title = movedButton(target)?.closest<HTMLElement>('.moved-title')
      if (!title) return
      const after = travelPicture(title, section.host)
      if (!after || after.rect.top + after.height > pane.bottom + 0.5) return
      place(ground, after.rect.left, after.rect.top, after.rect.width, after.height)
      const titlePair = [before.strip({ top: 0, height: before.rect.height }), after.strip({ top: 0, height: after.rect.height })]
      const pairs = pairTravelRows(before.rows, after.rows).map(pair => ({
        ...pair, old: pair.before && before.strip(pair.before), new: pair.after && after.strip(pair.after)
      }))
      const settled = after.strip({ top: 0, height: after.height })
      settled.classList.add('moved-settled')
      // Pre-size the layer and keep both endpoints detached from Monaco for the journey.
      layer.style.width = `${Math.max(rect.width, after.rect.width)}px`
      layer.style.height = `${Math.max(before.height, after.height)}px`
      const outgoing = h('div', { class: 'moved-morph-edge moved-morph-old' })
      const incoming = h('div', { class: 'moved-morph-edge moved-morph-new' })
      const strips = pairs.flatMap(pair => [pair.old, pair.new].filter(x => x !== undefined))
      settled.style.opacity = '0'
      const animated = [...titlePair, ...strips, outgoing, incoming]
      layer.replaceChildren(...animated, settled)
      context.append(clonedGround)
      const opacity = (node: HTMLElement, value: number) => { node.style.opacity = String(value) }
      const paint = (part: number) => {
        const p = ease(Math.min(1, part / 0.94))
        const side = end.side === 'old' ? p : 1 - p
        opacity(outgoing, p > 0 && p < 1 ? 1 - side : 0)
        opacity(incoming, p > 0 && p < 1 ? side : 0)
        opacity(titlePair[0], p < 0.5 ? 1 : 0)
        opacity(titlePair[1], p >= 0.5 ? 1 : 0)
        let y = mix(before.rect.height, after.rect.height, p)
        for (const [index, pair] of pairs.entries()) {
          const from = pair.before?.height ?? 0, to = pair.after?.height ?? 0
          const height = mix(from, to, p)
          const useNew = !!pair.new && (!pair.old || p >= 0.26 + 0.48 * index / pairs.length)
          if (pair.old) opacity(pair.old, useNew || !height ? 0 : 1)
          if (pair.new) opacity(pair.new, !useNew || !height ? 0 : 1)
          const piece = useNew ? pair.new : pair.old
          if (piece && height > 0) {
            piece.style.translate = `0 ${y}px`
            piece.style.scale = `1 ${height / (useNew ? to : from)}`
          }
          y += height
        }
        const edgeHeight = y / Math.max(before.height, after.height)
        outgoing.style.scale = incoming.style.scale = `1 ${edgeHeight}`
        layer.style.translate = `${(after.rect.left - rect.left) * p}px ${(after.rect.top - rect.top) * p}px`
        // The two contexts fade through the editor ground, so their text never overlaps.
        opacity(context, Math.max(0, 1 - 2 * p))
        opacity(wash, Math.min(1, 2 - 2 * p))
        if (p === 1) {
          opacity(ground, 0)
          for (const node of animated) opacity(node, 0)
          opacity(settled, 1)
        }
      }
      paint(0)
      return paint
    },
    cleanup: () => overlay.remove()
  }
}

function goToEnd(end: End, pressed: HTMLElement, time: number) {
  usedFeatureGuide('moved')
  const { side, other } = end
  const back = side === 'old' ? 'new' : 'old'
  const label = labelId(back, other)
  const source = pressed.closest<HTMLElement>('.moved-title')!
  jumpToMoved(other.path, back, other.start, label, undefined, { pressed: time, origin: { diffTop: diffEl.scrollTop, label: labelId(side, end.at) }, picture: () => morph(source, label, end) })
}

/** The model line of each title, by its label. */
function titleLines(s: Section) {
  const at = new Map<string, number>()
  const deleted = s.section.classList.contains('deleted') // its old lines are in the modified editor (buildSides)
  for (const side of ['old', 'new'] as const) {
    const [nos, text] = side === 'old' && !deleted ? [s.sides.oldNos, s.sides.original] : [s.sides.newNos, s.sides.modified]
    const lines = text.split('\n').flatMap((line, i) => (nos[i] === 0 && line === TITLE[side] ? [i + 1] : []))
    // One that is in a row of formatting changes has none.
    const ends = s.moved!.filter((end) => end.side === side && (s.ends?.find((x) => x.end === end)?.title ?? nos.some((no) => no && no >= end.at.start && no <= end.at.end)))
    for (const [i, end] of ends.sort((a, b) => a.at.start - b.at.start).entries()) at.set(labelId(side, end.at), lines[i])
  }
  return at
}
/** Opens a folded block, or folds it again: its title stays where it was pressed. */
function toggleBlock(end: End) {
  const s = [...sections.values()].find((x) => x.moved?.includes(end))
  if (!s) return
  const lineAfter = () => titleLines(s).get(labelId(end.side, end.at))
  const line = lineAfter()
  if (line) holdDiff({ s, view: end.side === 'old' && !s.section.classList.contains('deleted') ? 'old' : 'new', line, lineAfter })
  turnMove(end)
}

/** What stands above a block. For the keyboard and a screen reader the place is one stop, and what changed on the way another, only where something
 *  did; the button at the end does the same as the place for the pointer. The numbers are those of this end.
 *  While moved code folds, a press beside them opens and folds the block (`look`). */
function Title({ end, look }: { end: End; look?: EndLook }) {
  const { side, at, other, steps } = end
  const [old, here] = [side === 'old', other.path === at.path]
  const [dir, name] = here ? ['', 'L'] : [other.path.slice(0, other.path.lastIndexOf('/') + 1), other.path.slice(other.path.lastIndexOf('/') + 1)]
  const line = here ? String(other.start) : `:${other.start}`
  const full = t(old ? 'moved.to' : 'moved.from', { place: `${other.path}:${other.start}` })
  const { removed, added, edited } = tally(steps)
  const words = [removed && t('moved.removed', { n: removed }), added && t('moved.added', { n: added }), edited && t('moved.edited', { n: edited })].filter(Boolean).join(' · ')
  const signs = [removed && `−${removed}`, added && `+${added}`, edited && `~${edited}`].filter(Boolean).join(' ')
  const go = (e: { currentTarget: HTMLElement; timeStamp: number }) => goToEnd(end, e.currentTarget, e.timeStamp)
  const folds = foldMoves === 'fold' && look?.out.length ? t(look.open ? 'gap.fold' : 'forms.open', { n: sizeOf(look.out) }) : undefined
  return <>
    {folds && <button /* own-control: the whole title is its press area */ type="button" className="moved-fold" title={folds} aria-label={[at.name, t('moved.lines', { from: at.start, to: at.end })].filter(Boolean).join(', ')} aria-description={folds} aria-expanded={look!.open} data-anchor={`${labelId(side, at)}.fold`} onClick={() => toggleBlock(end)}>{icon(look!.open ? FOLD : UNFOLD)}</button>}
    <span className="moved-side-glyph" aria-hidden="true">{icon(old ? 'M4 5v14h6m2-7h8m-3-3 3 3-3 3' : 'M20 5v14h-6m-10-7h12m-3-3 3 3-3 3')}</span>
    {at.name && <b aria-hidden="true">{at.name}</b>}
    <span className="moved-what" aria-hidden="true"><span>{t(old ? (here ? 'moved.toHere' : 'moved.toFile') : here ? 'moved.fromHere' : 'moved.fromFile')}</span></span>
    {/* Where there is no room for the words, it says the way. */}
    <span className="moved-way" aria-hidden="true">{icon(old ? 'M5 12h14M12 5l7 7-7 7' : 'M19 12H5M12 19l-7-7 7-7')}</span>
    {/* Too long, it is cut in its middle: the folder first, then the name, never the line. */}
    <button type="button" className="moved-place" title={full} aria-label={full} data-anchor={labelId(side, at)} style={{ '--place': (name + line).length, '--digits': line.length } as CSSProperties} onClick={go}><span>{dir}</span><span>{name}</span><span>{line}</span></button>
    <span className="moved-range" aria-hidden="true">{t('moved.lines', { from: at.start, to: at.end })}</span>
    {steps.length
      ? <button type="button" className="moved-count" title={t('moved.next')} aria-label={words} aria-description={t('moved.next')} data-anchor={changesId(side, at)} onClick={() => goToChange(end)}><span>{words}</span><span>{signs}</span></button>
      : <span className="moved-count" aria-hidden="true"><span>{t('moved.same')}</span><span>{t('moved.sameShort')}</span></span>}
    <button type="button" className="moved-go" tabIndex={-1} aria-hidden="true" onClick={go}><span>{t(old ? 'moved.seeNew' : 'moved.seeOld')}</span>{icon('M7 7h10v10M7 17 17 7')}</button>
  </>
}

/** The part of a title that has the keyboard, by its name. */
export const focusedLabel = () => {
  const on = document.activeElement?.closest('.moved-title') && document.activeElement as HTMLElement
  return on ? on.dataset.anchor ?? on.closest('.moved-title')!.querySelector<HTMLElement>('.moved-place')!.dataset.anchor : undefined
}

/** What a jump leads to, lit for a moment as the line another jump shows (main.ts): a block, title and lines, or removed lines of a Unified view, by model line. */
type Lit = { id?: string; rows?: { s: Section; from: number; end: number } }
let lit: Lit | undefined
let litTimer = 0
function light(next?: Lit) {
  const was = lit
  lit = next
  clearTimeout(litTimer)
  if (next) litTimer = window.setTimeout(light, 3000)
  drawLit()
  for (const x of [was, next]) x?.rows?.s.moves?.paint()
}
export const lightMove = (label: string) => light({ id: label.replace(/\.changes$/, '') })
const drawLit = () => { for (const x of document.querySelectorAll<HTMLElement>('.moved-place')) x.closest('.moved-title')!.classList.toggle('shown-line', x.dataset.anchor === lit?.id) }

let observer: IntersectionObserver | undefined
/** Made at its first use: main.ts, which has `diffEl`, runs after this file. */
const near = () => observer ??= new IntersectionObserver((seen) => seen.some((x) => x.isIntersecting) && showMoves(), { root: diffEl, rootMargin: '100% 0px' })
export function forgetMoves(s: Section) {
  observer?.unobserve(s.section)
  s.moves?.clear()
  s.moves = undefined
}
/** Draws the moved blocks of the files that have their editor, each once it is a screen away: an opening waits for no other. Cheap when nothing changed. */
export function showMoves(target?: string) {
  const focused = focusedLabel()
  const wait = [...sections.values()].filter((s) => {
    if (target !== undefined && s.section.getAttribute('aria-label') !== target) return false
    if (!s.moved?.length) {
      forgetMoves(s)
      return false
    }
    return s.editor && (!s.moves || [s.moved, s.sides, s.split, foldMoves, locale(), typography].some((x, i) => x !== s.moves!.key[i]))
  })
  if (!wait.length) return
  const screen = diffEl.getBoundingClientRect()
  const boxes = wait.map((s) => s.section.getBoundingClientRect()) // before any is drawn, or each would be a layout of its own
  for (const [i, s] of wait.entries()) {
    if (s.section.getAttribute('aria-label') !== target && (!boxes[i].height || boxes[i].bottom < screen.top - screen.height || boxes[i].top > screen.bottom + screen.height)) {
      forgetMoves(s)
      near().observe(s.section)
      continue
    }
    near().unobserve(s.section)
    s.moves = draw(s, s.moved!)
  }
  if (lit) drawLit()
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
  const titles = titleLines(s)
  const looks = new Map(s.ends?.map((x) => [x.end, x]))
  const blocks = ends.flatMap((end) => {
    const on = end.side === 'old' && !deleted ? 'old' : 'new'
    const nos = on === 'old' ? s.sides.oldNos : s.sides.newNos
    const lines = nos.flatMap((no, i) => (no && no >= end.at.start && no <= end.at.end ? [i + 1] : []))
    const first = titles.get(labelId(end.side, end.at))
    if (!first) return [] // in a row of formatting changes, or hidden
    const kept = lines.filter((n) => same(end, nos[n - 1]))
    for (const n of kept) {
      deco[on].push({ range: new monaco.Range(n, 1, n, 1), options: { isWholeLine: true, className: 'moved-line', zIndex: -1, marginClassName: 'moved-line' } })
      if (on === 'old' && !s.split) gone.add(n)
    }
    return [{ end, on, ed: on === 'old' ? orig : mod, gone: on === 'old' && !s.split, first, last: lines.at(-1) ?? first, kept, top: 0 }]
  })
  // All of a file at once: each drawing of its own takes its time from an opening.
  const cuts = s.sides.cuts.filter(({ look: { end: { at }, out } }) => foldMoves === 'hide' || sizeOf(out) <= at.end - at.start)
  const heads = blocks.map(({ end }) => <Title end={end} look={looks.get(end)} />)
  drawSlot(layer, [...blocks.map(({ end, on }, i) => <Fragment key={labelId(end.side, end.at)}><div className={`moved-beside ${on}`} /><div className={`moved-title ${on}`} data-move-side={end.side}>{apart([heads[i]])}</div><div className={`moved-bar ${on}`} data-move-side={end.side} /></Fragment>),
    // Folded to its title alone, the title says why the numbers jump.
    ...cuts.map((_, i) => <div key={i} className="moved-cut" />)])
  const parts = blocks.map((x, i) => ({ ...x, beside: layer.children[i * 3] as HTMLElement, title: layer.children[i * 3 + 1] as HTMLElement, bar: layer.children[i * 3 + 2] as HTMLElement }))
  const lines = cuts.map((x, i) => ({ ...x, el: layer.children[blocks.length * 3 + i] as HTMLElement }))
  const scroll = () => {
    const [from, height] = [mod.getScrollTop(), mod.getLayoutInfo().height]
    layer.style.transform = `translateY(${-from}px)`
    // Out of sight it is no stop for Tab. Monaco puts the removed lines of Unified in their place with its first diff.
    for (const x of parts) x.title.style.visibility = x.bar.style.visibility = (x.gone && !s.diffed) ? 'hidden' : ''
    for (const x of lines) x.el.style.visibility = x.on === 'old' && !s.split && !s.diffed ? 'hidden' : ''
    // The one with the keyboard keeps it: the next press goes on from there.
    for (const x of parts) if ((x.top + lineHeight() <= from || x.top >= from + height) && !x.title.contains(document.activeElement)) x.title.style.visibility = 'hidden'
  }
  const { sides } = s
  /** How many rows each removed line of Unified takes. */
  let rows = new Map<number, number>()
  const place = () => {
    if (s.sides !== sides || !orig.getModel() || !mod.getModel()) return // another text is on its way in, and with it another draw
    layer.style.setProperty('--old-w', orig.getContainerDomNode().style.width) // as wide as Monaco made it: the editor in it is never under 5px
    layer.style.setProperty('--new-x', `${mod.getLayoutInfo().contentLeft}px`)
    for (const { el, on, line } of lines) {
      // Right under the line above it, but in Unified under the removed lines that come first.
      const ed = on === 'old' ? orig : mod
      const next = on === 'new' && !s.split && line < ed.getModel()!.getLineCount()
      const more = on === 'old' && !s.split && rows.get(line)
      el.style.top = `${next ? ed.getTopForLineNumber(line + 1) : more ? ed.getTopForLineNumber(line) + more * lineHeight() : ed.getBottomForLineNumber(line)}px`
    }
    for (const x of parts) {
      // A removed line of Unified has its other rows in Monaco's zone below it.
      const at = (n: number) => [x.ed.getTopForLineNumber(n), x.gone ? x.ed.getTopForLineNumber(n) + (rows.get(n) ?? 1) * lineHeight() : x.ed.getBottomForLineNumber(n)]
      const [top, bottom] = [at(x.first)[0], at(x.last)[1]]
      x.top = top
      x.title.style.top = x.bar.style.top = x.beside.style.top = `${top}px`
      x.bar.style.height = x.beside.style.height = `${bottom - top}px`
      x.title.style.setProperty('--block', `${bottom - top}px`)
      // One element for a block: its lines changed on the way and the cards in it are the gaps.
      if (s.split) continue
      const paint = (name: string, all: number[][]) => {
        const spans: number[][] = []
        for (const [from, to] of all) if (spans.at(-1)?.[1] === from) spans.at(-1)![1] = to; else spans.push([from, to])
        x.beside.style.setProperty(name, `${spans.map(([a, b]) => `transparent ${a - top}px, var(--moved-tint) ${a - top}px ${b - top}px, transparent ${b - top}px`).join() || 'transparent, transparent'}`)
      }
      paint('--kept', x.kept.map(at))
      // Beside its own numbers Monaco paints a removed line's first row only.
      if (x.gone) paint('--more', x.kept.filter((n) => rows.get(n)! > 1).map(at).map(([from, to]) => [from + lineHeight(), to]))
    }
    scroll()
  }
  s.moves?.clear()
  const marks = [orig.createDecorationsCollection(deco.old), mod.createDecorationsCollection(deco.new)]
  s.host.append(layer)
  const repaint = () => s.sides === sides && (rows = markGone(s, gone) ?? rows, place())
  repaint()
  const heard = [mod.onDidChangeViewZones(repaint), orig.onDidChangeViewZones(place), s.editor!.onDidUpdateDiff(repaint), mod.onDidLayoutChange(place), mod.onDidContentSizeChange(place), mod.onDidScrollChange(scroll)]
  return { key: heads.some(broke) ? [] : [s.moved, s.sides, s.split, foldMoves, locale(), typography], paint: repaint, clear: () => {
    for (const x of heard) x.dispose()
    for (const mark of marks) mark.clear()
    layer.remove()
    dropSlot(layer)
    markGone(s, new Set())
  } }
}

/** The rows of each removed line of the unified view, by its line in the old side's model. Monaco makes one zone for each change with removed lines, in their order, with a row for each line, or more where it wraps. It makes them anew now and then. */
export function goneRows(s: Section): { line: number; rows: HTMLElement[] }[] {
  const box = s.editor!.getModifiedEditor().getDomNode()
  if (s.split || !box) return [] // no box: the file is gone, with its light still on
  const zones = [...box.querySelectorAll<HTMLElement>('.view-zones > .line-delete')]
  const changes = (s.editor!.getLineChanges() ?? []).filter((c) => c.originalEndLineNumber)
  // A newer diff is on its way, and with it new zones: these can be of a longer text than the one there now.
  if (zones.length !== changes.length || changes.some((c) => c.originalEndLineNumber > s.models!.original.getLineCount())) return []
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
/** Gives the number of rows of each line. */
function markGone(s: Section, lines: Set<number>) {
  const any = new Map<Element, boolean>()
  const gone = goneRows(s)
  if (!gone.length) return // a newer diff may be on its way: what is known of the rows stays
  for (const { line, rows } of gone) for (const row of rows) {
    row.classList.toggle('moved-line', lines.has(line))
    row.classList.toggle('moved-sign', s.sides.oldNos[line - 1] === 0)
    row.classList.toggle('shown-line', lit?.rows?.s === s && line >= lit.rows.from && line < lit.rows.end)
    any.set(row.parentElement!, any.get(row.parentElement!) || lines.has(line))
  }
  for (const [zone, has] of any) zone.classList.toggle('has-moved', has)
  return new Map(gone.map(({ line, rows }) => [line, rows.length]))
}
const solid = (text: string) => text.replace(/\s/g, '')
