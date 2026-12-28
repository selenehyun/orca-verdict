/** @jsxImportSource ../vendor/react */
// Changed lines that differ only in form, as one row of the diff. The hunks tell which lines may (src/form-spans.ts), so the row is there from the
// first draw and no code moves later; once the file is near the screen the worker proves it over the whole files (src/forms.mjs). What is not
// proven opens again. The row is a line of the text itself: everything that counts lines works on the file as folded here (shownFile).
import { allForm, foldSpans, type FormKind, formKinds, type FormSpan, formSpans, SCRIPT, shownOf } from '../src/form-spans'
import type { Review, ReviewFile } from '../src/format'
import { locale, t } from '../src/i18n'
import { addTitles } from '../src/moved'
import * as monaco from '../vendor/monaco/monaco.js'
import type { ReactElement, ReactNode } from '../vendor/react/react.js'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../vendor/orca-ui/orca-ui.js'
import { colour, h, lineHeight, type Section, sections } from './diff'
import { openedFile } from './gaps'
import { pinnedLines } from './github'
import { changedPlaces, diffEl, explanationMarks, foldForms, holdDiff, render, review, typography } from './main'
import { tab } from './pending'
import { drawIn } from './ui'
import { whereOf } from './walk'

/** Rows the person opened: they stay open, also after a refresh, until the switch is turned. */
const opened = new Set<string>()
export const foldAgain = () => opened.clear()
/** What the worker said about lines of one diff of a file (sidesOf): the same text at another place, or in another state of the file, is
 *  asked about by itself. */
const proofs = new Map<string, boolean | 'asked'>()
/** Files with lines the worker was asked about: no head looks through the lines of the others at an opening. */
const askedOf = new Set<string>()
const idOf = (path: string, span: FormSpan) => `${path}\0${span.id}`
/** Where both sides are read, and what the review shows of them; nothing for a review with neither a repository nor a PR. */
function sidesOf(r: Review, file: ReviewFile) {
  const [was, now] = [whereOf('base', file.path, r).where, whereOf('head', file.path, r).where]
  const shown = shownOf(file.hunks!)
  return was && now && { was, now, shown, key: JSON.stringify([was, now, shown]) }
}
const touches = (x: FormSpan, side: 'old' | 'new', from: number, to = from) => from <= x[side][1] && to >= x[side][0]

/** The spans of a file that show as a row now. */
export function foldedSpans(file: ReviewFile): FormSpan[] {
  const r = review
  if (foldForms === 'off' || !r || !file.hunks) return []
  const all = formSpans(file)
  const at = all.length ? sidesOf(r, file) : undefined
  if (!at) return []
  // Nothing anybody said something about is hidden.
  const pins: { side: 'old' | 'new'; from: number; to?: number }[] = [
    ...r.findings.filter((f) => f.file === file.path).map((f) => ({ side: 'new' as const, from: f.line, to: f.endLine })),
    ...r.notes.filter((n) => n.file === file.path).map((n) => ({ side: 'new' as const, from: n.line })),
    ...(explanationMarks === 'off' ? [] : r.selectionExplanations ?? []).filter((x) => x.path === file.path).map((x) => ({ side: x.side, from: x.line, to: x.endLine })),
    ...changedPlaces().filter((p) => p.path === file.path).map((p) => ({ side: p.side, from: p.line })),
    ...pinnedLines(file.path)
  ]
  return all.filter((x) => !opened.has(idOf(file.path, x)) && proofs.get(at.key + x.id) !== false && !pins.some((p) => touches(x, p.side, p.from, p.to)))
}

const shown = new WeakMap<Section, { of: unknown[]; file: ReviewFile }>()
/** The file as its editor shows it, with opened gaps, each folded span as one line and a line for the title of each moved block: for whatever counts the editor's lines. */
export function shownFile(file: ReviewFile): ReviewFile {
  const s = sections.get(file.path)
  if (!file.hunks || !s || (!s.forms?.length && !s.moved?.length && !s.gaps)) return file
  const all = openedFile(file, s.gaps)
  const of = [all.hunks, s.forms, s.moved]
  const had = shown.get(s)
  if (had?.of.every((x, i) => x === of[i])) return had.file
  const now = addTitles(foldSpans(all, s.forms ?? []), s.moved ?? [])
  shown.set(s, { of, file: now })
  return now
}

/** Opens the row that holds this line, before going there. False: it is not in one. */
export function openForm(path: string, side: 'old' | 'new', from: number, to = from): boolean {
  const spans = sections.get(path)?.forms?.filter((x) => touches(x, side, from, to)) ?? []
  for (const span of spans) opened.add(idOf(path, span))
  return spans.length > 0
}

/** The rows among the lines `from` to `to` of one of a file's editors. */
export const rowsIn = (s: Section, view: 'old' | 'new', from: number, to: number) => s.sides.folds.flatMap((line, i) => {
  const at = view === 'new' ? line : s.sides.pairs.find(([, now]) => now === line)![0]
  return at >= from && at <= to ? [{ at, span: s.forms![i] }] : []
})
type Position = { lineNumber: number; column: number }
/** Opens them: no selection takes a row in place of its code. Gives where a place in that editor is then (`last`: the end of a selection);
 *  nothing when there was none. */
export function openRows(s: Section, path: string, view: 'old' | 'new', from: number, to: number) {
  const rows = rowsIn(s, view, from, to).map(({ at, span }) => ({ at, more: span[view][1] - span[view][0], id: idOf(path, span) }))
  if (!rows.length) return
  for (const row of rows) opened.add(row.id)
  render()
  return ({ lineNumber, column }: Position, last = false): Position => {
    const on = rows.some((x) => x.at === lineNumber)
    return { lineNumber: rows.reduce((sum, x) => sum + (x.at < lineNumber || (last && x.at === lineNumber) ? x.more : 0), lineNumber), column: on ? (last ? 1e6 : 1) : column }
  }
}

/** Every changed line of the file is one of form only, as far as it is proven: said in its head. */
export function onlyForm(r: Review, file: ReviewFile): boolean {
  if (foldForms === 'off' || !file.hunks || !askedOf.has(file.path)) return false
  const spans = formSpans(file)
  const at = spans.length ? sidesOf(r, file) : undefined
  return !!at && spans.every((x) => proofs.get(at.key + x.id) === true) && allForm(file, spans)
}

/** Orca refuses a message over 64 KiB. */
const MOST = 400
async function prove(path: string) {
  const file = review?.files.find((f) => f.path === path)
  const at = file?.hunks && sidesOf(review!, file)
  const spans = at ? formSpans(file).filter((x) => !proofs.has(at.key + x.id)) : []
  if (!at || !spans.length || foldForms === 'off') return
  askedOf.add(path)
  for (const x of spans) proofs.set(at.key + x.id, 'asked')
  const asked = spans.slice(0, MOST)
  // No answer is a no, also when the bind or Orca never ends the call: no row stays at "checking".
  const late = new Promise<undefined>((ok) => setTimeout(ok, 40_000))
  const same = await Promise.race([late, tab('forms.prove', { was: { ...at.was, files: [] }, now: { ...at.now, files: [] }, spans: asked.map((x) => ({ old: x.old, new: x.new })), shown: at.shown }, { timeoutMs: 40_000 }).then((x) => x?.same, () => undefined)])
  spans.forEach((x, i) => proofs.set(at.key + x.id, same?.[i] === true))
  // Lines that open above the code being read must not move it.
  if (spans.some((_, i) => same?.[i] !== true)) holdDiff()
  render()
}
let observer: IntersectionObserver | undefined
/** A screen before the file comes into view. Made at its first use: main.ts, which has `diffEl`, runs after this file. */
const near = () => observer ??= new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) void prove(target.getAttribute('aria-label')!)
}, { root: diffEl, rootMargin: '100% 0px' })

function open(path: string, span: FormSpan, byKey: boolean) {
  opened.add(idOf(path, span))
  render()
  const s = sections.get(path)
  if (!byKey || !s?.editor) return
  // The row had the focus: the first of its lines takes it.
  const line = s.sides.newNos.indexOf(span.new[0]) + 1
  s.editor.getModifiedEditor().setPosition({ lineNumber: line, column: 1 })
  s.editor.getModifiedEditor().focus()
}

/** Draws the row of each folded span, and watches the files that still have some to prove. Cheap when nothing changed. */
export function showForms() {
  if (!review) return
  for (const [path, s] of sections) {
    const spans = s.editor ? s.forms ?? [] : []
    if (!spans.length && !s.formRows) continue
    const file = spans.length ? review.files.find((x) => x.path === path) : undefined
    const at = file?.hunks && sidesOf(review, file)
    const sure = spans.map((x) => !!at && proofs.get(at.key + x.id) === true)
    const unproven = sure.includes(false) && at ? at.key : undefined
    // An observer tells of a section in view once: observed anew when its lines are read elsewhere now (bound late, a new commit).
    if (s.unproven !== unproven) near().unobserve(s.section)
    if ((s.unproven = unproven)) near().observe(s.section)
    const key = [s.sides, s.split, foldForms, locale(), typography, sure.join()]
    if (s.formRows?.key.every((x, i) => x === key[i])) continue
    s.formRows?.clear()
    s.formRows = spans.length ? { key, clear: draw(s, path, spans, sure) } : undefined
  }
}

/** What of the form changed in these lines, once they are proven. Nothing: it cannot be told for sure. */
const kinds = new WeakMap<FormSpan, { kinds: FormKind[] | undefined }>()
function kindsOf(span: FormSpan) {
  const had = kinds.get(span) ?? { kinds: formKinds(...span.text) }
  kinds.set(span, had)
  return had.kinds
}
const list = (names: string[]) => names.reduce((all, next) => t('forms.list', { list: all, next }))
/** Up to three kinds are named in a row, the rest is `more`; a tooltip names `all`. */
function why(of: FormKind[], all = false) {
  const names = of.map((x) => t(`forms.kind.${x}`))
  return t('forms.only', { what: list(all || names.length < 4 ? names : [...names.slice(0, 3), t('forms.kind.more')]) })
}
/** The same for a whole file, for its head. */
export function whyOnly(file: ReviewFile) {
  const of = formSpans(file).map(kindsOf)
  return of.includes(undefined) ? undefined : why([...new Set(of.flatMap((x) => x!))], true)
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

function draw(s: Section, path: string, spans: FormSpan[], sure: boolean[]) {
  const [was, editor] = [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()]
  const focused = document.activeElement?.closest<HTMLElement>('.form-row')?.dataset.anchor
  const widgets: { on: monaco.editor.ICodeEditor; widget: monaco.editor.IContentWidget }[] = []
  const add = (on: monaco.editor.ICodeEditor, id: string, line: number, row: ReactElement, tip?: string) => {
    const box = h('div', { class: 'form-at', style: `--row: ${lineHeight()}px` })
    drawIn(box, tip ? <TooltipProvider><Tip text={tip}>{row}</Tip></TooltipProvider> : row)
    widgets.push({ on, widget: { getId: () => id, getDomNode: () => box, getPosition: () => ({ position: { lineNumber: line, column: 1 }, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] }) } })
  }
  s.sides.folds.forEach((line, i) => {
    const [span, id] = [spans[i], `form.${path}:${spans[i].new[0]}`]
    const [del, plus] = [span.old, span.new].map(([from, to]) => to - from + 1)
    const of = sure[i] ? kindsOf(span) : undefined
    const plain = t(sure[i] ? 'forms.row' : 'forms.checking', { n: plus })
    const code = foldForms === 'code'
    const text = of ? why(of) : plain
    const does = t(!sure[i] ? 'forms.open' : SCRIPT.test(path) ? 'forms.tip' : 'forms.tipSpaces')
    const tip = `${of ? why(of, true) : plain}${sure[i] ? '.' : ''} ${does}`
    const counts = t('forms.counts', { del, add: plus })
    // The name says the reason already, unless it is cut to three kinds.
    const about = of && of.length > 3 ? tip : does
    const minus = <b className="minus">{`−${del}`}</b>
    const start = (side: 'old' | 'new') => <span className="form-code" ref={(el) => { el?.append(first(s, span, side)) }} />
    // `aria-describedby`: the open tooltip would take the place of the description. Orca's tooltip takes 20 ms of an opening with 300 files, so a row has it once it is proven.
    add(editor, id, line, <button type="button" className="form-row" data-anchor={id} aria-expanded={false} aria-label={code ? undefined : `${counts}. ${text}`} aria-description={code ? `${counts}. ${about}` : about} aria-describedby={undefined} title={sure[i] ? undefined : tip} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => open(path, span, e.detail === 0)}>
      {code && start('new')}
      {/* Lucide's unfold-vertical icon (ISC). */}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2M15 19l-3 3-3-3M15 5l-3-3-3 3" /></svg>
      {!code && !s.split && minus}
      {!code && <b className="plus">{`+${plus}`}</b>}
      <span className="form-why">{code && of ? t('forms.many', { n: plus, why: text }) : text}</span>
    </button>, sure[i] ? tip : undefined)
    if (!s.split) return
    // The old side's half of the row, for the pointer: the button beside it has the name and the keyboard.
    const old = s.sides.pairs.find(([, now]) => now === line)![0]
    add(was, `old ${id}`, old, <div className="form-row" aria-hidden="true" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault() }} onClick={() => open(path, span, false)}>{code ? start('old') : minus}</div>, sure[i] ? tip : undefined)
  })
  for (const { on, widget } of widgets) on.addContentWidget(widget)
  // The room beside the numbers and the font of the code, both as Monaco has them.
  const rooms = [was, editor].map((on) => {
    const { fontWeight, fontSize, fontFamily } = on.getOption(monaco.editor.EditorOption.fontInfo)
    on.getDomNode()!.style.setProperty('--form-font', `${fontWeight} ${fontSize}px ${fontFamily}`)
    const room = () => on.getDomNode()!.style.setProperty('--form-room', `${on.getLayoutInfo().contentWidth}px`)
    room()
    return on.onDidLayoutChange(room)
  })
  if (focused && document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  return () => {
    for (const { on, widget } of widgets) on.removeContentWidget(widget)
    for (const room of rooms) room.dispose()
  }
}
