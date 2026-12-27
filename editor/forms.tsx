/** @jsxImportSource ../vendor/react */
// Changed lines that differ only in form, as one row of the diff. The hunks tell which lines may (src/form-spans.ts), so the row is there from the
// first draw and no code moves later; once the file is near the screen the worker proves it over the whole files (src/forms.mjs). What is not
// proven opens again. The row is a line of the text itself: everything that counts lines works on the file as folded here (shownFile).
import { allForm, foldSpans, type FormSpan, formSpans } from '../src/form-spans'
import type { Review, ReviewFile } from '../src/format'
import { locale, t } from '../src/i18n'
import * as monaco from '../vendor/monaco/monaco.js'
import { h, lineHeight, type Section, sections } from './diff'
import { pinnedLines } from './github'
import { changedPlaces, diffEl, explanationMarks, foldForms, holdDiff, render, review } from './main'
import { tab } from './pending'
import { drawIn } from './ui'
import { whereOf } from './walk'

/** Rows the person opened: they stay open, also after a refresh. */
const opened = new Set<string>()
/** What the worker said about lines of two commits: true while it is asked too. */
const proofs = new Map<string, boolean | 'asked'>()
/** Files with lines the worker was asked about: no head looks through the lines of the others at an opening. */
const askedOf = new Set<string>()
const idOf = (path: string, span: FormSpan) => `${path}\0${span.tag}`
/** Where both sides are read; nothing for a review with neither a repository nor a PR. */
function sidesOf(r: Review, path: string) {
  const [was, now] = [whereOf('base', path, r).where, whereOf('head', path, r).where]
  return was && now && { was, now, key: JSON.stringify([was, now]) }
}
const touches = (x: FormSpan, side: 'old' | 'new', from: number, to = from) => from <= x[side][1] && to >= x[side][0]

/** The spans of a file that show as a row now. */
export function foldedSpans(file: ReviewFile): FormSpan[] {
  const r = review
  if (!foldForms || !r || !file.hunks) return []
  const all = formSpans(file)
  const at = all.length ? sidesOf(r, file.path) : undefined
  if (!at) return []
  // Nothing anybody said something about is hidden.
  const pins: { side: 'old' | 'new'; from: number; to?: number }[] = [
    ...r.findings.filter((f) => f.file === file.path).map((f) => ({ side: 'new' as const, from: f.line, to: f.endLine })),
    ...r.notes.filter((n) => n.file === file.path).map((n) => ({ side: 'new' as const, from: n.line })),
    ...(explanationMarks === 'off' ? [] : r.selectionExplanations ?? []).filter((x) => x.path === file.path).map((x) => ({ side: x.side, from: x.line, to: x.endLine })),
    ...changedPlaces().filter((p) => p.path === file.path).map((p) => ({ side: p.side, from: p.line })),
    ...pinnedLines(file.path)
  ]
  return all.filter((x) => !opened.has(idOf(file.path, x)) && proofs.get(at.key + x.tag) !== false && !pins.some((p) => touches(x, p.side, p.from, p.to)))
}

const shown = new WeakMap<FormSpan[], { hunks: ReviewFile['hunks']; file: ReviewFile }>()
/** The file as its editor shows it, with each folded span as one line: for whatever counts the editor's lines. */
export function shownFile(file: ReviewFile): ReviewFile {
  const forms = sections.get(file.path)?.forms
  if (!forms?.length || !file.hunks) return file
  const had = shown.get(forms)
  if (had?.hunks === file.hunks) return had.file
  const folded = foldSpans(file, forms)
  shown.set(forms, { hunks: file.hunks, file: folded })
  return folded
}

/** Opens the row that holds this line, before going there. False: it is not in one. */
export function openForm(path: string, side: 'old' | 'new', from: number, to = from): boolean {
  const spans = sections.get(path)?.forms?.filter((x) => touches(x, side, from, to)) ?? []
  for (const span of spans) opened.add(idOf(path, span))
  return spans.length > 0
}

/** Every changed line of the file is one of form only, as far as it is proven: said in its head. */
export function onlyForm(r: Review, file: ReviewFile): boolean {
  if (!foldForms || !file.hunks || !askedOf.has(file.path)) return false
  const spans = formSpans(file)
  const at = spans.length ? sidesOf(r, file.path) : undefined
  return !!at && spans.every((x) => proofs.get(at.key + x.tag) === true) && allForm(file, spans)
}

/** Orca refuses a message over 64 KiB. */
const MOST = 400
async function prove(path: string) {
  const file = review?.files.find((f) => f.path === path)
  const at = file && sidesOf(review!, path)
  const spans = at ? formSpans(file).filter((x) => !proofs.has(at.key + x.tag)) : []
  if (!at || !spans.length || !foldForms) return
  askedOf.add(path)
  for (const x of spans) proofs.set(at.key + x.tag, 'asked')
  const asked = spans.slice(0, MOST)
  const same = await tab('forms.prove', { was: { ...at.was, files: [] }, now: { ...at.now, files: [] }, spans: asked }, { timeoutMs: 40_000 }).then((x) => x?.same, () => undefined)
  spans.forEach((x, i) => proofs.set(at.key + x.tag, same?.[i] === true))
  // Lines that open above the code being read must not move it.
  if (spans.some((_, i) => same?.[i] !== true)) holdDiff()
  render()
}
/** A screen before the file comes into view. */
const near = new IntersectionObserver((entries) => {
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
    const at = spans.length ? sidesOf(review, path) : undefined
    const sure = spans.map((x) => !!at && proofs.get(at.key + x.tag) === true)
    if (sure.includes(false)) near.observe(s.section)
    else near.unobserve(s.section)
    const key = [s.sides, locale(), lineHeight(), sure.join()]
    if (s.formRows?.key.every((x, i) => x === key[i])) continue
    s.formRows?.clear()
    s.formRows = spans.length ? { key, clear: draw(s, path, spans, sure) } : undefined
  }
}

function draw(s: Section, path: string, spans: FormSpan[], sure: boolean[]) {
  const editor = s.editor!.getModifiedEditor()
  const focused = document.activeElement?.closest<HTMLElement>('.form-row')?.dataset.anchor
  const widgets = s.sides.folds.map((line, i): monaco.editor.IContentWidget => {
    const box = h('div', { class: 'form-at', style: `--row: ${lineHeight()}px` })
    const [span, id] = [spans[i], `form.${path}:${spans[i].new[0]}`]
    const n = span.new[1] - span.new[0] + 1
    drawIn(box, <button type="button" className="form-row" data-anchor={id} aria-expanded={false} title={t('forms.open')} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => open(path, span, e.detail === 0)}>
      {/* Lucide's unfold-vertical icon (ISC). */}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2M15 19l-3 3-3-3M15 5l-3-3-3 3" /></svg>
      <span>{t(sure[i] ? 'forms.row' : 'forms.checking', { n })}</span>
    </button>)
    return { getId: () => id, getDomNode: () => box, getPosition: () => ({ position: { lineNumber: line, column: 1 }, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] }) }
  })
  for (const widget of widgets) editor.addContentWidget(widget)
  if (focused && document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  return () => { for (const widget of widgets) editor.removeContentWidget(widget) }
}
