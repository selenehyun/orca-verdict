/** @jsxImportSource ../vendor/react */
// Changed lines that differ only in form, as one row of the diff. The hunks tell which lines may (src/form-spans.ts), so the row is there from the
// first draw and no code moves later. White space alone is sure from the hunks; for the rest the worker proves it over the whole files once the
// file is near the screen (src/forms.mjs), and what is not proven opens again. The row is a line of the text itself: everything that counts lines works on the file as folded here (shownFile).
// Hidden (`hideForms`), the new lines stand there as unchanged ones instead, only once they are proven.
// Moved code folds and hides the same way (`foldMoves`): its lines are left out of that file at both ends (src/moved.ts leftOut), and it opens by the same presses and jumps.
import { allForm, foldSpans, type FormKind, type FormSpan, formSpans, KINDS, placeOf, shownOf, spacedParts, spanKinds } from '../src/form-spans'
import { fileStatus, type Review, type ReviewFile, textTag } from '../src/format'
import type { Sides } from '../src/diff-model'
import { locale, t } from '../src/i18n'
import { addTitles, type End, type EndLook, leftOut, sizeOf } from '../src/moved'
import * as monaco from '../vendor/monaco/monaco.js'
import { Fragment, type ReactElement, type ReactNode } from '../vendor/react/react.js'
import { createPortal } from '../vendor/react/react-dom.js'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../vendor/orca-ui/orca-ui.js'
import { colour, fileFolded, h, lineHeight, type Section, sections } from './diff'
import { openedFile } from './gaps'
import { pinnedLines } from './github'
import { changedPlaces, diffEl, explanationMarks, foldForms, foldMoves, formKindsOff, hideForms, holdDiff, render, review, typography } from './main'
import { endsIn } from './moved'
import { tab } from './pending'
import { previewsFile } from './preview'
import { apartByKey, broke, drawSlot, dropSlot } from './review-root'
import { whereOf } from './walk'

/** Rows the person opened: they stay open, also after a refresh, until the switch is turned. */
const opened = new Set<string>()
/** Files whose hidden lines the person asked to see. */
const shownAll = new Set<string>()
export const foldAgain = () => (opened.clear(), shownAll.clear(), spacesSeen.clear())
/** What the worker said about lines of one diff of a file (sidesOf): the same text at another place, or in another state of the file, is
 *  asked about by itself. */
const proofs = new Map<string, boolean | 'asked'>()
const idOf = (path: string, span: FormSpan) => `${path}\0${span.id}`
/** What it is known as when opened: itself, or the block it is a part of (spacedParts). */
const idsOf = (path: string, span: FormSpan) => [idOf(path, span), `${path}\0${span.id.split('+')[0]}`]
const isOpened = (path: string, span: FormSpan) => idsOf(path, span).some((id) => opened.has(id))
/** Files in which the person opened lines with other white space: those show its colours, which the editor has for a whole file or not at all. */
export const spacesSeen = new Set<string>()
function openSpan(path: string, span: FormSpan) {
  // Hidden, the parts of a block go before its proof is in and the whole block after it: the block is opened, so that neither answer hides these lines again.
  opened.add(hideForms ? idsOf(path, span)[1] : idOf(path, span))
  if (kindsOf(span)?.every((kind) => kind !== 'indent' && kind !== 'spaces')) return
  spacesSeen.add(path)
}
/** Where both sides are read, and what the review shows of them; nothing for a review with neither a repository nor a PR. */
function sidesOf(r: Review, file: ReviewFile) {
  const [was, now] = [whereOf('base', file.path, r).where, whereOf('head', file.path, r).where]
  const shown = shownOf(file.hunks!)
  return was && now && { was, now, shown, key: JSON.stringify([was, now, shown]) }
}
const touches = (x: FormSpan, side: 'old' | 'new', from: number, to = from) => from <= x[side][1] && to >= x[side][0]

/** The person wants to see changes of this kind like any other. */
export const keptForm = (kind: FormKind) => (foldForms !== 'off' || hideForms) && formKindsOff.has(kind)

type Look = { /** Those that show as a row. */ rows: FormSpan[]; open?: ReadonlySet<FormSpan>; /** Those that show as unchanged lines. */ hidden: FormSpan[]; /** Those that may be hidden, also while the person looks at them. */ able: FormSpan[]; /** Some are not proven yet. */ wait: boolean; /** How the ends of moved code show, while it folds or hides. */ ends: EndLook[] }
const PLAIN: Look = { rows: [], hidden: [], able: [], wait: false, ends: [] }
export const fileAt = (path: string) => review?.files.find((x) => x.path === path)
const ids = new WeakMap<End, string>()
/** A block that the person opened, told by its text. */
function moveId(end: End) {
  const { path, start, end: last } = end.at
  let id = ids.get(end)
  if (!id) {
    const lines = fileAt(path)!.hunks!.flatMap((x) => x.lines).filter((l) => l.type === (end.side === 'old' ? 'del' : 'add') && (l.oldNo ?? l.newNo)! >= start && (l.oldNo ?? l.newNo)! <= last)
    ids.set(end, id = `${path}\0${end.side}\0${textTag(lines.map((l) => l.text).join('\n'))}`)
  }
  return id
}
const allMoves = (path: string) => `${path}\0moved`
/** What changed on the way shows at the new place, but only while that file shows its code. */
const showsCode = (path: string) => !!fileAt(path)?.hunks && !fileFolded(review!, path) && !previewsFile(path)
/** How the lines of a file that may differ only in form, and its moved code, show now. */
export function formLook(file: ReviewFile): Look {
  const r = review
  if (!r || !file.hunks) return PLAIN
  const all = foldForms === 'off' && !hideForms ? [] : formSpans(file, hideForms)
  const moved = foldMoves === 'off' ? [] : endsIn(file.path)
  if (!all.length && !moved.length) return PLAIN
  // Nothing anybody said something about is hidden. A deleted file is known by its old lines.
  const head = fileStatus(file) === 'deleted' ? 'old' as const : 'new' as const
  const pins: { side: 'old' | 'new'; from: number; to?: number }[] = [
    ...r.findings.filter((f) => f.file === file.path).map((f) => ({ side: head, from: f.line, to: f.endLine })),
    ...r.notes.filter((n) => n.file === file.path).map((n) => ({ side: head, from: n.line })),
    ...(explanationMarks === 'off' ? [] : r.selectionExplanations ?? []).filter((x) => x.path === file.path).map((x) => ({ side: x.side, from: x.line, to: x.endLine })),
    ...changedPlaces().filter((p) => p.path === file.path).map((p) => ({ side: p.side, from: p.line })),
    ...pinnedLines(file.path)
  ]
  const ends = moved.map((end): EndLook => {
    const away = end.side === 'old' && showsCode(end.other.path)
    const out = leftOut(end, pins.filter((p) => p.side === end.side), away)
    const open = shownAll.has(allMoves(file.path)) || (opened.size > 0 && opened.has(moveId(end)))
    return { end, out, open, away, title: open || foldMoves === 'fold' || sizeOf(out) <= end.at.end - end.at.start }
  })
  if (!all.length) return { ...PLAIN, ends }
  if (hideForms || moved.length) pins.push(...endsIn(file.path).map((x) => ({ side: x.side, from: x.at.start, to: x.at.end })))
  const at = all.some((x) => !x.sure) && sidesOf(r, file)
  let wait = false
  const free = all.flatMap((x) => {
    const proof = x.sure || (!!at && proofs.get(at.key + placeOf(x)))
    // What changed in them is read only when it decides: a row waits for its proof.
    if (proof !== false && ((!hideForms && !formKindsOff.size) || kindsOf(x)?.every((kind) => !formKindsOff.has(kind)))) {
      if (!hideForms || proof === true) return [x]
      wait = true
    }
    return spacedParts(x, formKindsOff, hideForms)
  }).filter((x) => !pins.some((p) => touches(x, p.side, p.from, p.to)))
  const closed = (x: FormSpan) => !isOpened(file.path, x)
  if (!hideForms) {
    if (!opened.size) return { ...PLAIN, ends, rows: free }
    const open = new Set<FormSpan>()
    const rows = free.filter((x) => opened.has(idOf(file.path, x)) ? (open.add(x), true) : closed(x))
    return { ...PLAIN, ends, rows, open: open.size ? open : undefined }
  }
  return { rows: [], hidden: shownAll.has(file.path) ? [] : free.filter(closed), able: free, wait, ends }
}
const sum = (spans: FormSpan[], side: 'old' | 'new') => spans.reduce((n, x) => n + x[side][1] - x[side][0] + 1, 0)
/** How many changed lines of a file show as unchanged ones (`all`: old and new; would, while the person looks at them); nothing while none can. */
export function hiddenLines(file: ReviewFile) {
  if (!hideForms) return
  const { hidden, able } = formLook(file)
  const of = hidden.length ? hidden : able
  if (able.length) return { minus: sum(hidden, 'old'), plus: sum(hidden, 'new'), all: sum(of, 'old') + sum(of, 'new'), of }
}
/** Shows them in this file only, or hides them again. */
export function turnHidden(file: ReviewFile) {
  const { hidden, able } = formLook(file)
  if (hidden.length) shownAll.add(file.path)
  else {
    shownAll.delete(file.path)
    for (const x of able) for (const id of idsOf(file.path, x)) opened.delete(id)
  }
  render()
}
/** What hidden moved code takes from the line counts of a file, and how many of its lines are left out (`all`: also would be, while the person looks at
 *  them). A line that changed on the way counts once: at the new place, unless the old one shows it. */
export function hiddenMoves(file: ReviewFile) {
  if (foldMoves !== 'hide') return
  const { ends } = formLook(file)
  const able = ends.filter((x) => x.out.length)
  const out = able.filter((x) => !x.open)
  const from = { plus: 0, minus: 0 }
  for (const { end, away } of out) from[end.side === 'old' ? 'minus' : 'plus'] += end.at.end - end.at.start + 1 - (away ? 0 : end.changed.length)
  for (const { end } of ends) {
    const dropped = end.side === 'new' ? end.steps.reduce((n, step) => n + step.old.length, 0) : 0
    const old = dropped && formLook(fileAt(end.other.path)!).ends.find((x) => x.end.steps === end.steps && x.end.side === 'old')
    if (old && old.away && old.out.length && !old.open) from.minus -= dropped
  }
  return { ...from, hides: out.length > 0, all: (out.length ? out : able).reduce((n, x) => n + sizeOf(x.out), 0) }
}
/** Shows them in this file only, or hides them again. */
export function turnMoves(file: ReviewFile) {
  const { ends } = formLook(file)
  if (ends.some((x) => x.out.length && !x.open)) shownAll.add(allMoves(file.path))
  else {
    shownAll.delete(allMoves(file.path))
    for (const { end } of ends) opened.delete(moveId(end))
  }
  render()
}
/** Opens one block, or folds it again. */
export function turnMove(end: End) {
  const id = moveId(end)
  if (!opened.delete(id)) opened.add(id)
  render()
}
/** Before a draw in which lines hide or show again for another reason than an opening, such as a proof or a note: the code being read stays. */
export function holdForms(r: Review) {
  if ((hideForms || foldMoves !== 'off') && r.files.some((file) => {
    const s = sections.get(file.path)
    if (!s?.editor || s.drawn !== file.hunks) return false
    const { hidden, ends } = formLook(file)
    if (ends.some((x) => { const had = s.ends?.find((y) => y.end === x.end); return had && !x.open && (had.open || String(had.out) !== String(x.out)) })) return true
    if (!hideForms) return false
    return hidden.some((x) => !s.hidden?.includes(x)) || s.hidden?.some((x) => !hidden.includes(x) && !isOpened(file.path, x))
  })) holdDiff()
}

const shown = new WeakMap<Section, { of: unknown[]; file: ReviewFile }>()
/** The file as its editor shows it, with opened gaps, each folded span as one line, the hidden ones as unchanged lines and a line for the title of each moved block: for whatever counts the editor's lines. */
export function shownFile(file: ReviewFile): ReviewFile {
  const s = sections.get(file.path)
  if (!file.hunks || !s || (!s.forms?.length && !s.hidden?.length && !s.moved?.length && !s.gaps)) return file
  const all = openedFile(file, s.gaps)
  const of = [all.hunks, s.forms, s.openForms, s.hidden, s.moved, s.ends]
  const had = shown.get(s)
  if (had?.of.every((x, i) => x === of[i])) return had.file
  const now = addTitles(foldSpans(foldSpans(all, s.forms ?? [], false, s.openForms), s.hidden ?? [], true), s.moved ?? [], s.ends)
  shown.set(s, { of, file: now })
  return now
}

/** Opens the row or the moved block that holds this line, or shows the old lines that are hidden, before going there. False: it stands in the text. */
export function openForm(path: string, side: 'old' | 'new', from: number, to = from): boolean {
  const s = sections.get(path)
  const spans = [...s?.forms ?? [], ...(side === 'old' && s?.hidden || [])].filter((x) => !s?.openForms?.has(x) && touches(x, side, from, to))
  for (const span of spans) openSpan(path, span)
  // From the file itself: it may have no editor yet.
  const file = foldMoves === 'off' ? undefined : fileAt(path)
  const on = file && fileStatus(file) === 'deleted' ? 'old' : side
  const blocks = file ? formLook(file).ends.filter((x) => !x.open && x.end.side === on && x.out.some(([a, b]) => from <= b && to >= a)) : []
  for (const { end } of blocks) opened.add(moveId(end))
  return spans.length + blocks.length > 0
}

const oldAt = new WeakMap<Sides, Map<number, number>>()
function oldFormLine(sides: Sides, line: number) {
  let map = oldAt.get(sides)
  if (!map) oldAt.set(sides, map = new Map(sides.pairs.map(([o, n]) => [n, o])))
  return map.get(line)!
}

/** The rows among the lines `from` to `to` of one of a file's editors. */
export const rowsIn = (s: Section, view: 'old' | 'new', from: number, to: number, withOpen = false) => s.sides.folds.flatMap((line, i) => {
  const span = s.forms![i]
  if (!withOpen && s.openForms?.has(span)) return []
  const at = view === 'new' ? line : oldFormLine(s.sides, line)
  return at >= from && at <= to ? [{ at, span }] : []
})
/** The hidden blocks among these lines of the old side, where the new lines stand for the old ones. */
export const hiddenIn = (s: Section, from: number, to: number) => {
  if (!s.hidden?.length) return []
  const places = new Map(s.sides.pairs.map(([old, now]) => [s.sides.newNos[now - 1], old]))
  return s.hidden.flatMap((span) => {
    const at = places.get(span.new[0])!
    return at <= to && at + span.new[1] - span.new[0] >= from ? [{ at, span }] : []
  })
}
/** Where these lines of an editor go on over lines of moved code that are left out: all such places of those blocks. */
const cutsIn = (s: Section, view: 'old' | 'new', from: number, to: number) => {
  const over = new Set(s.sides.cuts.filter((x) => x.on === view && from <= x.line && to > x.line).map((x) => x.look))
  return s.sides.cuts.filter((x) => over.has(x.look))
}
/** What stands in these lines of an editor in place of the file's own, or between them. */
export const standIns = (s: Section, view: 'old' | 'new', from: number, to: number): { at: number; span?: FormSpan }[] =>
  [...rowsIn(s, view, from, to), ...(view === 'old' ? hiddenIn(s, from, to) : []), ...cutsIn(s, view, from, to).map((x) => ({ at: x.line + 1 }))]
type Position = { lineNumber: number; column: number }
/** Something is about to be written on these new lines: hidden, they show as changed from now on. */
export function openNew(s: Section, path: string, from: number, to: number) {
  const spans = s.hidden?.filter((x) => touches(x, 'new', from, to)) ?? []
  for (const span of spans) openSpan(path, span)
  return spans.length > 0
}
/** Opens them: no selection takes a stand-in for its code. Gives where a place in that editor is then (`last`: the end of a selection);
 *  nothing when there was none. */
export function openRows(s: Section, path: string, view: 'old' | 'new', from: number, to: number) {
  const cuts = cutsIn(s, view, from, to)
  const spans = [...rowsIn(s, view, from, to), ...(view === 'old' ? hiddenIn(s, from, to) : [])]
  const rows = [...spans.map(({ at, span }) => {
    const size = s.hidden?.includes(span) ? span.new[1] - span.new[0] + 1 : 1
    return { at, size, lead: Number(!s.hidden?.includes(span)), more: span[view][1] - span[view][0] + 1 - size }
  }), ...cuts.map((x) => ({ at: x.line + 1, size: 0, lead: Number(!x.look.title), more: x.size }))]
  if (!rows.length) return
  for (const { span } of spans) openSpan(path, span)
  for (const { look } of cuts) opened.add(moveId(look.end))
  render()
  return ({ lineNumber, column }: Position, last = false): Position => {
    const on = rows.find((x) => x.at <= lineNumber && lineNumber < x.at + x.size)
    const above = rows.reduce((n, x) => n + (x.at + x.size <= lineNumber ? x.more + x.lead : 0), 0)
    if (!on) return { lineNumber: lineNumber + above, column }
    // As many lines as before: each is the one that stood there. Else the whole block.
    return { lineNumber: above + on.lead + (on.more ? on.at + (last ? on.size + on.more - 1 : 0) : lineNumber), column: last ? 1e6 : 1 }
  }
}

/** Every changed line of the file is one of form only, as far as it is proven: said in its head. Once the file has its editor: an opening does
 *  not match the lines of all files. */
export function onlyForm(r: Review, file: ReviewFile): boolean {
  if ((foldForms === 'off' && !hideForms) || !file.hunks || !sections.get(file.path)?.editor) return false
  const spans = formSpans(file, hideForms)
  const at = spans.some((x) => !x.sure) && sidesOf(r, file)
  return spans.every((x) => x.sure || (at && proofs.get(at.key + placeOf(x)) === true)) && allForm(file, spans)
}

/** Orca refuses a message over 64 KiB. */
const MOST = 400
async function prove(path: string) {
  const file = review?.files.find((f) => f.path === path)
  const at = file?.hunks && sidesOf(review!, file)
  const spans = at ? formSpans(file, hideForms).filter((x) => !x.sure && !proofs.has(at.key + placeOf(x))) : []
  if (!at || !spans.length || (foldForms === 'off' && !hideForms)) return
  for (const x of spans) proofs.set(at.key + placeOf(x), 'asked')
  const asked = spans.slice(0, MOST)
  // No answer is a no, also when the bind or Orca never ends the call: no row stays at "checking".
  const late = new Promise<undefined>((ok) => setTimeout(ok, 40_000))
  const same = await Promise.race([late, tab('forms.prove', { was: { ...at.was, files: [] }, now: { ...at.now, files: [] }, spans: asked.map((x) => ({ old: x.old, new: x.new })), shown: at.shown }, { timeoutMs: 40_000 }).then((x) => x?.same, () => undefined)])
  spans.forEach((x, i) => proofs.set(at.key + placeOf(x), same?.[i] === true))
  // Lines that open above the code being read must not move it.
  if (spans.some((_, i) => same?.[i] !== true)) holdDiff()
  render()
}
let observer: IntersectionObserver | undefined
/** A screen before the file comes into view. Made at its first use: main.ts, which has `diffEl`, runs after this file. */
const near = () => observer ??= new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) void prove(target.getAttribute('aria-label')!)
}, { root: diffEl, rootMargin: '100% 0px' })

function clearRows(s: Section) {
  if (!s.formRows) return
  dropSlot(s.host)
  s.formRows.clear()
  s.formRows = undefined
}

export function forgetForms(s: Section) {
  observer?.unobserve(s.section)
  clearRows(s)
}

function toggle(s: Section, path: string, span: FormSpan, row: HTMLElement, byKey = false) {
  const lineAfter = () => s.sides.folds[s.forms!.indexOf(span)]
  const { top, bottom } = diffEl.getBoundingClientRect()
  const y = row.getBoundingClientRect().top
  holdDiff(y >= Math.max(top, s.head.getBoundingClientRect().bottom) && y < bottom ? { s, view: 'new', line: lineAfter(), lineAfter } : undefined)
  if (isOpened(path, span)) for (const id of idsOf(path, span)) opened.delete(id)
  else openSpan(path, span)
  render()
  if (byKey && document.activeElement === document.body) {
    const focus = () => s.host.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(row.dataset.anchor!)}"]`)?.focus({ preventScroll: true })
    focus()
    if (document.activeElement === document.body) requestAnimationFrame(() => { if (document.activeElement === document.body) focus() })
  }
}

/** Draws the row of each folded span, and watches the files that still have some to prove. Cheap when nothing changed. */
export function showForms() {
  if (!review) return
  for (const [path, s] of sections) {
    const spans = s.editor ? s.forms ?? [] : []
    const wait = !!s.editor && !!s.formWait
    const file = spans.length || wait ? review.files.find((x) => x.path === path) : undefined
    const at = file?.hunks && sidesOf(review, file)
    const sure = spans.map((x) => x.sure || (!!at && proofs.get(at.key + placeOf(x)) === true))
    const unproven = (wait || sure.includes(false)) && at ? at.key : undefined
    // An observer tells of a section in view once: observed anew when its lines are read elsewhere now (bound late, a new commit).
    if (s.unproven !== unproven) near().unobserve(s.section)
    if ((s.unproven = unproven)) near().observe(s.section)
    if (!spans.length && !s.formRows) continue
    const key = [s.sides, s.split, foldForms, locale(), typography, sure.join()]
    if (s.formRows?.key.every((x, i) => x === key[i])) continue
    const focused = s.host.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>('.form-row')?.dataset.anchor : undefined
    if (spans.length) s.formRows = draw(s, path, spans, sure, focused, !!s.formRows && s.formRows.key[0] !== s.sides, key)
    else clearRows(s)
  }
}

/** What of the form changed in these lines. Nothing: it cannot be told for sure. */
const kinds = new WeakMap<FormSpan, { kinds: FormKind[] | undefined }>()
function kindsOf(span: FormSpan) {
  const had = kinds.get(span) ?? { kinds: spanKinds(span) }
  kinds.set(span, had)
  return had.kinds
}
const list = (names: string[]) => names.reduce((all, next) => t('forms.list', { list: all, next }))
/** Up to three kinds are named in a row, the rest is `more`; a tooltip names `all`. */
export function why(of: FormKind[], all = false) {
  const names = of.map((x) => t(`forms.kind.${x}`))
  return t('forms.only', { what: list(all || names.length < 4 ? names : [...names.slice(0, 3), t('forms.kind.more')]) })
}
/** The same for a whole file, or these blocks of it, for its head. */
export function whyOnly(file: ReviewFile, spans = formSpans(file, hideForms)) {
  const of = spans.map(kindsOf)
  return of.includes(undefined) ? undefined : why(KINDS.filter((kind) => of.some((x) => x!.includes(kind))), true)
}

/** The first line of a row's code, coloured. One element each, so that a row drawn again does not go through its plain text. */
const firsts = new WeakMap<FormSpan, { old?: HTMLElement; new?: HTMLElement }>()
/** Longer than any screen is wide. */
const LONG = 400
function first(s: Section, span: FormSpan, side: 'old' | 'new') {
  const had = firsts.get(span) ?? {}
  firsts.set(span, had)
  if (had[side]) return had[side]
  const lines = span.text[side === 'old' ? 0 : 1].split('\n')
  const text = lines.find((x) => /\S/.test(x))!.trimEnd()
  // shortcut: coloured by itself, so text inside JSX can look like code. Take the hunk's lines before it when that shows.
  const code = had[side] = h('code', { 'data-lang': s.models!.modified.getLanguageId(), class: lines.length > 1 ? 'more' : '', style: `--least: ${text.length + 2}ch` }, text.slice(0, LONG))
  void colour(code)
  return code
}

/** What a row says: what changed and how many lines, or the first line of `code`. Without `del` only the new ones (Split). */
export const RowText = ({ del, plus, text, code, expanded }: { del?: number; plus: number; text: string; code?: ReactNode; expanded?: boolean }) => <>
  {code}
  {/* Lucide's unfold-vertical and fold-vertical icons (ISC). */}
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={expanded ? 'M12 22v-6m0-8V2M4 12H2m8 0H8m8 0h-2m8 0h-2m-5 7-3-3-3 3m6-14-3 3-3-3' : 'M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2M15 19l-3 3-3-3M15 5l-3-3-3 3'} /></svg>
  {!code && del !== undefined && <b className="minus">{`−${del}`}</b>}
  {!code && <b className="plus">{`+${plus}`}</b>}
  <span className="form-why">{text}</span>
</>

/** Orca's tooltip, in place of `title`. */
function Tip({ text, children }: { text: string | false; children: ReactNode }) {
  return (
    <Tooltip>
      {/* Not when the focus comes back from what the control opened: only Tab comes from another control. */}
      <TooltipTrigger asChild onFocus={(e) => { if (!e.relatedTarget || (e.relatedTarget as Element).closest('[role="dialog"]')) e.preventDefault() }}>{children}</TooltipTrigger>
      {/* Esc closes it and still reaches the review: Radix would mark the key as used, and a second Esc would be needed. */}
      {text && <TooltipContent className="max-w-[calc(100vw-1rem)]" onEscapeKeyDown={(e) => { e.preventDefault = () => Reflect.deleteProperty(e, 'preventDefault') }}>{text}</TooltipContent>}
    </Tooltip>
  )
}

function draw(s: Section, path: string, spans: FormSpan[], sure: boolean[], focused: string | undefined, changedLines: boolean, key: unknown[]) {
  const [was, editor] = [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()]
  const widgets: { on: monaco.editor.ICodeEditor; widget: monaco.editor.IContentWidget }[] = []
  const rows: ReactElement[] = []
  const add = (on: monaco.editor.ICodeEditor, id: string, line: number, row: ReactElement, tip?: string) => {
    const box = h('div', { class: 'form-at', style: `--row: ${lineHeight()}px` })
    rows.push(<Fragment key={id}>{createPortal(tip ? <TooltipProvider><Tip text={tip}>{row}</Tip></TooltipProvider> : row, box)}</Fragment>)
    widgets.push({ on, widget: { getId: () => id, getDomNode: () => box, getPosition: () => ({ position: { lineNumber: line, column: 1 }, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] }) } })
  }
  s.sides.folds.forEach((line, i) => {
    const [span, id] = [spans[i], `form.${path}:${spans[i].new[0]}`]
    const expanded = s.openForms?.has(span) ?? false
    const [del, plus] = [span.old, span.new].map(([from, to]) => to - from + 1)
    const of = sure[i] ? kindsOf(span) : undefined
    const plain = t(sure[i] ? 'forms.row' : 'forms.checking', { n: plus })
    const code = foldForms === 'code'
    const text = of ? why(of) : plain
    const does = expanded ? t('gap.fold', { n: plus }) : t(!sure[i] ? 'forms.open' : !span.sure ? 'forms.tip' : span.spaced.some((x) => x.dashes) ? 'forms.tipTable' : 'forms.tipSpaces')
    const tip = `${of ? why(of, true) : plain}${sure[i] ? '.' : ''} ${does}`
    const counts = t('forms.counts', { del, add: plus })
    // The name says the reason already, unless it is cut to three kinds.
    const about = of && of.length > 3 ? tip : does
    const minus = <b className="minus">{`−${del}`}</b>
    const start = (side: 'old' | 'new') => <span className="form-code" ref={(el) => { el?.append(first(s, span, side)) }} />
    // `aria-describedby`: the open tooltip would take the place of the description. Orca's tooltip takes 20 ms of an opening with 300 files, so a row has it once it is proven.
    add(editor, id, line, <button type="button" className="form-row" data-anchor={id} aria-expanded={expanded} aria-label={code ? undefined : `${counts}. ${text}`} aria-description={code ? `${counts}. ${about}` : about} aria-describedby={undefined} title={sure[i] ? undefined : tip} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => toggle(s, path, span, e.currentTarget, e.detail === 0)}>
      <RowText del={s.split ? undefined : del} plus={plus} text={code && of ? t('forms.many', { n: plus, why: text }) : text} code={code && start('new')} expanded={expanded} />
    </button>, sure[i] ? tip : undefined)
    if (!s.split) return
    // The old side's half of the row, for the pointer: the button beside it has the name and the keyboard.
    const old = oldFormLine(s.sides, line)
    add(was, `old ${id}`, old, <div className="form-row" aria-hidden="true" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }} onClick={(e) => toggle(s, path, span, e.currentTarget)}>{code ? start('old') : minus}</div>, sure[i] ? tip : undefined)
  })
  drawSlot(s.host, apartByKey(rows))
  s.formRows?.clear()
  for (const { on, widget } of widgets) on.addContentWidget(widget)
  // Monaco places a new widget at the top until its first render.
  if (changedLines) {
    editor.render(true)
    if (s.split) was.render(true)
  }
  // The room beside the numbers and the font of the code, both as Monaco has them.
  const rooms = [was, editor].map((on) => {
    const { fontWeight, fontSize, fontFamily } = on.getOption(monaco.editor.EditorOption.fontInfo)
    on.getDomNode()!.style.setProperty('--form-font', `${fontWeight} ${fontSize}px ${fontFamily}`)
    const room = () => on.getDomNode()!.style.setProperty('--form-room', `${on.getLayoutInfo().contentWidth}px`)
    room()
    return on.onDidLayoutChange(room)
  })
  if (focused && document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  return { key: rows.some(broke) ? [NaN] : key, clear: () => {
    for (const { on, widget } of widgets) on.removeContentWidget(widget)
    for (const room of rooms) room.dispose()
  } }
}
