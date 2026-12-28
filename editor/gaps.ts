// The lines a diff skips between two hunks, opened from the line-number gutter of the `@@` row (src/gaps.ts). Nothing is read, asked or
// counted before a press; how many lines are skipped is told by the hunks, once the file is near the screen.
import type { ReviewFile } from '../src/format'
import { shownOf } from '../src/form-spans'
import { fits, type Gap, gapsOf, openGaps, type Opened, plainReason, STEP } from '../src/gaps'
import { coded, locale, t, text as textOf } from '../src/i18n'
import * as monaco from '../vendor/monaco/monaco.js'
import { button, foldsOf, h, lineHeight, type Section, sections } from './diff'
import { announce } from './github'
import { diffEl, focusMode, holdDiff, render, review, typography } from './main'
import { diffText, whereOf } from './walk'

/** What the person opened in a file, by gap. A new one for each change. `at`: the version of the file, `failed`: why a gap did not open, as it was told. */
export type Look = { at: string; side: 'old' | 'new'; text?: string[]; opened: ReadonlyMap<number, Opened>; failed: ReadonlyMap<number, string> }
const looks = new Map<string, Look>()
const failure = (error: string) => t('gap.failed', { error: plainReason(error) })
/** The side to read, the same text in a gap: the old one is always a commit. A review that brings its text may have the new one only. */
const sideOf = ({ content }: ReviewFile) => (content && content.base === undefined && content.head !== undefined ? 'new' : 'old')
const sourceOf = (file: ReviewFile) => diffText(sideOf(file) === 'old' ? 'base' : 'head', file.path, review!)
const versionOf = (file: ReviewFile) => JSON.stringify([whereOf('base', file.path, review!).where, shownOf(file.hunks!)])

/** What is open in this file. A new commit closes its gaps. */
export function lookOf(file: ReviewFile): Look | undefined {
  const look = looks.get(file.path)
  return look && review && file.hunks && look.at === versionOf(file) ? look : undefined
}
/** The same as a key for what is drawn. */
export function gapSig(file: ReviewFile) {
  const look = lookOf(file)
  return look && (look.opened.size || look.failed.size) ? [...look.opened, ...look.failed, locale()] : 0
}

const drawnBy = new WeakMap<Look, { hunks: ReviewFile['hunks']; locale: string; file: ReviewFile }>()
/** The file with its opened lines as context, for what counts or shows lines. The review's own hunks stay the change alone. */
export function openedFile(file: ReviewFile, look = lookOf(file)): ReviewFile {
  if (!look || !file.hunks || look.at !== versionOf(file) || !(look.opened.size || look.failed.size)) return file
  const had = drawnBy.get(look)
  if (had?.hunks === file.hunks && had?.locale === locale()) return had!.file
  const now = openGaps(file, look.text ?? [], look.side, look.opened, (k, { size }) => {
    const { top, bottom } = look.opened.get(k) ?? { top: 0, bottom: 0 }
    const error = look.failed.get(k)
    return error !== undefined ? `${failure(error)} ${file.hunks![k].header}` : top + bottom >= size ? t('gap.fold', { n: size }) : undefined
  })
  drawnBy.set(look, { hunks: file.hunks, locale: locale(), file: now })
  return now
}
/** Shared lines of the file's editor that the review's own hunks do not have, as [original, modified]. */
export function openedLines(s: Section, file: ReviewFile): [number, number][] {
  if (!s.gaps?.opened.size) return []
  const own = new Set(file.hunks!.flatMap((x) => x.lines.map((l) => l.newNo)))
  return s.sides.pairs.filter(([, line]) => s.sides.newNos[line - 1] && !own.has(s.sides.newNos[line - 1]))
}

type Press = 'down' | 'up' | 'all' | 'fold'
async function press(path: string, k: number, gap: Gap, what: Press, by: HTMLElement, byKey: boolean) {
  const find = () => review?.files.find((f) => f.path === path)
  const file = find()
  if (!file?.hunks || by.ariaBusy) return
  const at = versionOf(file)
  let text = lookOf(file)?.text
  let error = ''
  if (!text) {
    by.ariaBusy = 'true'
    const got = await sourceOf(file).load()
    by.ariaBusy = null
    const now = find()
    if (!now?.hunks || versionOf(now) !== at) return // another commit meanwhile: these lines are not its lines
    text = got.text?.split('\n')
    if (text && !fits(text, now.hunks, sideOf(now) === 'old' ? 'oldNo' : 'newNo')) (text = undefined, error = coded('gap.other'))
    else if (!text) error = got.error ?? ''
  }
  const had = looks.get(path)?.at === at ? looks.get(path) : undefined
  const [opened, failed] = [new Map(had?.opened), new Map(had?.failed)]
  const { top, bottom } = opened.get(k) ?? { top: 0, bottom: 0 }
  if (text) failed.clear() // the file is here now, for all its gaps
  if (!text) (failed.set(k, error), announce(failure(error)))
  else if (what === 'fold') opened.delete(k)
  else opened.set(k, { top: what === 'all' ? gap.size : top + (what === 'down' ? STEP : 0), bottom: what === 'all' ? 0 : bottom + (what === 'up' ? STEP : 0) })
  looks.set(path, { at, side: sideOf(file), text, opened, failed })
  holdDiff()
  render()
  const s = sections.get(path)
  if (!byKey || !text || what !== 'all' || !s?.editor) return
  // As with a row of formatting changes: the first of its lines takes the focus.
  const editor = s.editor.getModifiedEditor()
  editor.setPosition({ lineNumber: s.sides.newNos.indexOf(gap.new + top) + 1, column: 1 })
  editor.focus()
}

/** Lucide unfold-vertical and fold-vertical, and chevron-down and chevron-up with a line where the hunk goes on (ISC). */
const ICONS: Record<Press, string> = {
  all: '<path d="M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2M15 19l-3 3-3-3M15 5l-3-3-3 3"/>',
  fold: '<path d="M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2M15 19l-3-3-3 3M15 5l-3 3-3-3"/>',
  down: '<path d="m6 9 6 6 6-6M6 20h12"/>',
  up: '<path d="m18 15-6-6-6 6M6 4h12"/>'
}
function buttons(path: string, k: number, gap: Gap, look: Look | undefined) {
  const { top, bottom } = look?.opened.get(k) ?? { top: 0, bottom: 0 }
  const left = gap.size - top - bottom
  const error = look?.failed.get(k)
  // Before the first hunk there is no code to go on from.
  const all: [Press, string][] = left <= 0 ? [['fold', t('gap.fold', { n: gap.size })]]
    : [...(left > STEP ? [...(k ? [['down', t('gap.down', { n: STEP })] as [Press, string]] : []), ['up', t('gap.up', { n: STEP })] as [Press, string]] : []), ['all', t('gap.open', { n: left })]]
  return all.map(([what, label]) => {
    const b = button([], { class: 'gap-btn', title: [label, ...(error === undefined ? [] : [failure(error)]), ...(error && textOf(error) !== plainReason(error) ? [textOf(error)] : [])].join('\n'), 'aria-label': label, 'data-anchor': `gap.${path}.${k}.${what === 'fold' ? 'all' : what}` }, () => {}) /* own-control: it stands in the line-number column, one line of code high */
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[what]}</svg>`
    b.addEventListener('click', (e) => void press(path, k, gap, what, b, e.detail === 0))
    b.addEventListener('mousedown', (e) => e.stopPropagation())
    return b
  })
}

const seen = new WeakSet<Element>()
let observer: IntersectionObserver | undefined
/** A screen before the file comes into view. Made at its first use, as in forms.tsx. */
const near = () => observer ??= new IntersectionObserver((entries) => {
  const came = entries.filter((x) => x.isIntersecting)
  for (const { target } of came) (seen.add(target), observer!.unobserve(target))
  if (came.length) showGaps()
}, { root: diffEl, rootMargin: '100% 0px' })

/** Draws the buttons of each gap. Cheap when nothing changed. */
export function showGaps() {
  if (!review) return
  for (const [path, s] of sections) {
    if (!s.editor) continue
    if (!seen.has(s.section)) {
      near().observe(s.section)
      continue
    }
    const key = [s.sides, s.split, locale(), typography]
    if (s.gapRows?.key.every((x, i) => x === key[i])) continue
    const focused = document.activeElement?.closest<HTMLElement>('.gap-btn')
    const held = focused?.matches(':focus-visible') && s.host.contains(focused) ? focused.dataset.anchor : undefined
    s.gapRows?.clear()
    s.gapRows = undefined
    const file = review.files.find((x) => x.path === path)
    if (!file?.hunks) continue
    const on = s.split ? s.editor.getOriginalEditor() : s.editor.getModifiedEditor()
    const boxes: { box: HTMLElement; row: number }[] = []
    const widgets = gapsOf(file.hunks).flatMap((gap, k): monaco.editor.IGlyphMarginWidget[] => {
      const row = s.sides.headers[k]
      if (!gap || !row) return []
      const line = s.split ? s.sides.pairs.find(([, now]) => now === row)![0] : row
      const box = h('div', { class: 'gap-at', style: `--row: ${lineHeight()}px` }, h('div', {}, ...buttons(path, k, gap, s.gaps)))
      boxes.push({ box, row })
      return [{ getId: () => `gap.${k}`, getDomNode: () => box, getPosition: () => ({ lane: monaco.editor.GlyphMarginLane.Center, zIndex: 10, range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 } }) }]
    })
    for (const widget of widgets) on.addGlyphMarginWidget(widget)
    // Focus view can fold the row away, and Monaco would put its buttons over the number of the line above.
    const editor = s.editor
    const place = () => {
      const folds = focusMode ? foldsOf(editor) : []
      for (const { box, row } of boxes) (box.firstElementChild as HTMLElement).hidden = folds.some(([from, to]) => row >= from && row < to)
    }
    place()
    const folding = on.onDidChangeHiddenAreas(place)
    s.gapRows = { key, clear: () => (folding.dispose(), widgets.forEach((widget) => on.removeGlyphMarginWidget(widget))) }
    if (!held) continue
    on.render(true)
    const all = boxes.flatMap(({ box }) => [...box.querySelectorAll('button')])
    ;(all.find((x) => x.dataset.anchor === held) ?? all.find((x) => x.dataset.anchor === held.replace(/\w+$/, 'all')))?.focus({ preventScroll: true })
  }
}
