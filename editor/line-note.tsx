/** @jsxImportSource ../vendor/react */
// Who changed the line the person went to last, and why, faint at its end: a press opens its history (line-history.tsx), the pointer or
// the keyboard on it a card with what that commit did to the line. Read once the caret rests, and shown only when there is something to
// show: no placeholder, and nothing on the page moves.
import type { Hunk } from '../src/format'
import { agoTime, historyLines, type LineAnchor } from '../src/gh-model'
import { ariaKey, keyOf, locale, t, text as textOf } from '../src/i18n'
import type { HistoryRow } from '../src/protocol'
import * as monaco from '../vendor/monaco/monaco.js'
import { h, lineHeight, type Section } from './diff'
import { openedFile } from './gaps'
import { hasHistory, HistoryAuthor, LinesDiff, openHistory, PullChip, repoOf, subjectOf } from './line-history'
import { lineNotes, review } from './main'
import { whole, why } from './pending'
import { removedLine } from './symbols'
import { drawSlot, dropSlot } from './review-root'
import { Btn, type ReactElement } from './ui'
import { whereOf } from './walk'

/** How long the caret stays on a line before it is asked about. */
const REST_MS = 250
/** For the pointer: before the card opens, and to get from the text into it. */
const HOVER_MS = 200
/** Under this the text would say nothing. */
const LEAST = 72
const GAP = 24

type Place = { path: string; anchor: LineAnchor } & ({ s: Section; ed: monaco.editor.ICodeEditor; view: 'old' | 'new'; at: number } | { row: HTMLElement })
type Note = { place: Place; stop: AbortController; back(): void; box?: HTMLElement; card?: HTMLElement; row?: HistoryRow; draw?(content?: ReactElement): void; clear?(): void }
let note: Note | undefined
/** By the lines asked about: null has no past. For as long as the tab is open. */
const known = new Map<string, HistoryRow | null>()

/** The person's caret came to a line of code, or to none that can have a note. */
export function noteLine(place: Place | undefined, back: () => void = () => {}) {
  const was = note?.place
  if (was && place && 'at' in was && 'at' in place && was.ed === place.ed && was.at === place.at) return
  hideNote()
  const source = review
  const file = source?.files.find((f) => f.path === place?.path)
  if (!lineNotes || !place || !source || !file || !hasHistory(file.path)) return
  const { ref, line, endLine } = historyLines(openedFile(file), place.anchor.side, place.anchor.line, place.anchor.line)
  const { where } = whereOf(ref, file.path, source)
  if (ref === 'head' || !where) return // new here: it has no past
  const me: Note = note = { place, stop: new AbortController(), back }
  const key = JSON.stringify([where.ref, where.path, line, endLine])
  setTimeout(async () => {
    if (note !== me) return
    // A failure is not worth a word here: the history itself says it when asked.
    const row = known.has(key) ? known.get(key) : await whole('history.line', { path: where.path, line, endLine, ref: where.ref, ...repoOf(source) }, { signal: me.stop.signal, timeoutMs: 40_000 }).then(({ row, late }) => {
      if (!late) known.set(key, row ?? null)
      return row
    }, () => undefined)
    if (note === me && row) show(me, row)
  }, REST_MS)
}
/** The rows of removed lines in the unified view are not Monaco's: no caret goes there, a press does. */
export function noteRemoved(path: string, e: MouseEvent, back: () => void) {
  const row = (e.target as Element).closest<HTMLElement>('.line-delete > .view-line')
  const line = row && getSelection()?.isCollapsed && removedLine(row, e.clientY)?.line
  if (line) noteLine({ path, anchor: { side: 'LEFT', line }, row }, back)
}
export function hideNote() {
  const was = note
  note = undefined
  was?.stop.abort()
  was?.clear?.()
}
/** The history of the noted line, for the key: while the keyboard is on the note, or the line is one no caret can be on. */
export function noteHistory(): boolean {
  if (!note?.box?.isConnected || !(note.box.contains(document.activeElement) || 'row' in note.place)) return false
  openNoted()
  return true
}
function openNoted() {
  const { place: { path, anchor }, back } = note!
  hideNote()
  openHistory(path, anchor, back)
}

const nameOf = (row: HistoryRow) => `${row.author}, ${agoTime(row.date)} · ${subjectOf(row)}${row.pull ? ` (#${row.pull.number})` : ''}`
function show(me: Note, row: HistoryRow) {
  const { place } = me
  me.row = row
  const name = nameOf(row)
  const box = me.box = h('div', { class: 'line-note-box', style: `--row: ${lineHeight()}px` })
  let content: ReactElement | undefined
  me.draw = (next = content) => {
    content = next
    drawSlot(box, <>
      <button type="button" className="line-note" aria-label={`${t('history.title')}: ${name}`} aria-expanded={!!me.card?.matches(':popover-open')} aria-keyshortcuts={ariaKey('lineHistory')}>{name}</button>
      <div className="line-card" popover="manual" role="group" aria-label={t('history.title')}>{content}</div>
    </>)
  }
  me.draw()
  const card = me.card = box.querySelector<HTMLElement>('.line-card')!
  const text = box.querySelector('button')!
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = (go: () => void) => (clearTimeout(timer), (timer = setTimeout(() => note === me && go(), HOVER_MS)))
  text.addEventListener('click', openNoted)
  text.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && soon(() => openCard(me)))
  card.addEventListener('pointerenter', () => clearTimeout(timer))
  box.addEventListener('pointerleave', () => soon(() => box.contains(document.activeElement) || closeCard(me)))
  text.addEventListener('focus', () => text.matches(':focus-visible') && openCard(me))
  box.addEventListener('focusout', (e) => box.contains(e.relatedTarget as Node | null) || closeCard(me))
  // Monaco would take a press for one on the code.
  for (const type of ['mousedown', 'pointerdown'] as const) box.addEventListener(type, (e) => e.stopPropagation())
  const scrolled = (e: Event) => card.contains(e.target as Node) || closeCard(me)
  addEventListener('scroll', scrolled, true)
  // A label of the agent cursor on this line comes first. It moves by its style alone.
  const cursor = new MutationObserver(yieldNote)
  for (const el of document.querySelectorAll('.ac, .ac-cap, .ac-det')) cursor.observe(el, { attributeFilter: ['style', 'class', 'hidden'] })
  const { anchor } = place
  // The diff may be another by now.
  const off = 'at' in place ? atLine('line-note', place.ed, place.at, () => place.s.sides[place.view === 'new' ? 'newNos' : 'oldNos'][place.at - 1] === anchor.line, text, box) : void atRemoved(place.row, text, box)
  me.clear = () => {
    clearTimeout(timer)
    removeEventListener('scroll', scrolled, true)
    cursor.disconnect()
    off?.()
    box.remove()
    dropSlot(box)
  }
  yieldNote()
  requestAnimationFrame(yieldNote) // Monaco gives it its place with the next frame
}

/** Puts `text` in `box` at the end of a line of an editor, for as long as it is `still` that line. Gives what takes it away. */
export function atLine(id: string, ed: monaco.editor.ICodeEditor, at: number, still: () => boolean, text: HTMLElement, box: HTMLElement) {
  const widget: monaco.editor.IContentWidget = {
    getId: () => id, getDomNode: () => box,
    getPosition: () => {
      const model = ed.getModel()
      if (!model || !still()) return null
      const position = { lineNumber: at, column: model.getLineMaxColumn(at) }
      const left = ed.getScrolledVisiblePosition(position)?.left
      const room = left === undefined ? 0 : ed.getLayoutInfo().contentLeft + ed.getLayoutInfo().contentWidth - left - GAP - 8
      text.style.maxWidth = `${Math.max(0, room)}px` // Monaco sets its own on the box
      return room >= LEAST ? { position, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] } : null
    }
  }
  ed.addContentWidget(widget)
  const sized = ed.onDidLayoutChange(() => ed.layoutContentWidget(widget))
  return () => {
    sized.dispose()
    if (ed.getModel()) ed.removeContentWidget(widget)
  }
}
/** In the zone Monaco draws them in. It makes a new one with the next diff, and the text goes with the old. */
export function atRemoved(row: HTMLElement, text: HTMLElement, box: HTMLElement) {
  const zone = row.parentElement
  if (!zone) return
  const code = document.createRange()
  code.selectNodeContents(row)
  const end = code.getBoundingClientRect().right
  const room = zone.closest('.editor')!.getBoundingClientRect().right - end - GAP - 8
  if (room < LEAST) return
  text.style.maxWidth = `${room}px`
  box.style.top = row.style.top
  box.style.left = `${end - zone.getBoundingClientRect().left}px`
  // The code Monaco repeats there is hidden from screen readers (exposeZones), this is not.
  zone.removeAttribute('aria-hidden')
  for (const x of zone.querySelectorAll('.view-line')) x.setAttribute('aria-hidden', 'true')
  zone.append(box)
}

/** What has the end of a line before this: the agent's words, and the other labels of a line. */
const FIRST = '.ac:is(.lbl, .go, .ac-answer):not([hidden]), .ac-cap.in, .ac-det.in, .ac-selection:not([hidden]), .changed-behavior-inline, .moved-title'
/** Then the reason of a potential issue (new-code.tsx), where its export is used (reach.ts), and this last. */
const RISK = '.risk-note', REACH = '.reach-note'
export function yieldNote() {
  const own = note?.box?.isConnected && (note.box.firstElementChild as HTMLElement)
  const reach = [...document.querySelectorAll<HTMLElement>(REACH)]
  const risk = [...document.querySelectorAll<HTMLElement>(RISK)]
  if (!own && !reach.length && !risk.length) return // Nothing has to make room for a label at the end of a line.
  const first = [...document.querySelectorAll<HTMLElement>(FIRST)] // once: a package.json can have many
  for (const text of [...risk, ...reach, ...(own ? [own] : [])]) {
    if (text.matches(RISK)) text.style.paddingLeft = ''
    const at = text.getBoundingClientRect()
    if (!at.height) continue
    const taking = (text === own ? [...first, ...risk, ...reach] : reach.includes(text) ? [...first, ...risk] : first).filter((el) => {
      const b = el.getBoundingClientRect()
      return b.height && el.style.visibility !== 'hidden' && b.top < at.bottom - 2 && b.bottom > at.top + 2 && (!el.matches(`${RISK}, ${REACH}`) || el.closest('.editor') === text.closest('.editor'))
    })
    // The reason of a potential issue goes on after the name of a changed behavior, in the room there is.
    const after = text.matches(RISK) && taking.length === 1 && taking[0]!.matches('.changed-behavior-inline') ? taking[0]!.getBoundingClientRect().right - at.left + 16 : 0
    const taken = after ? parseFloat(text.style.maxWidth) - after < LEAST : taking.length > 0
    if (after && !taken) text.style.paddingLeft = `${after}px`
    if (taken && text === own) closeCard(note!)
    text.style.visibility = taken ? 'hidden' : ''
  }
}

type Diff = { hunks: Hunk[]; path: string } | { error: string }
const hunksOf = new Map<string, Promise<Diff>>()
/** From GitHub the commit's diff is a request of its own: once the card is asked for. */
function openCard(me: Note) {
  const { card, box } = me
  const row = me.row!
  if (!card || !box?.isConnected || (box.firstElementChild as HTMLElement).style.visibility || card.matches(':popover-open')) return
  const draw = (diff?: Diff) => {
    me.draw!(<LineCard row={row} diff={diff} />)
    place()
  }
  const place = () => {
    if (!card.matches(':popover-open')) return
    const text = box.firstElementChild!.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: tall } = card
    card.style.left = `${Math.max(8, Math.min(text.left, innerWidth - w - 8))}px`
    card.style.top = `${text.bottom + 4 + tall <= innerHeight - 8 ? text.bottom + 4 : Math.max(8, text.top - tall - 4)}px`
  }
  card.showPopover()
  if (row.hunks) return draw({ hunks: row.hunks, path: row.path })
  draw()
  const key = `${row.sha} ${row.path} ${row.lines?.join('\n')}`
  if (!hunksOf.has(key)) hunksOf.set(key, whole('history.patch', { ...repoOf(review!), path: row.path, sha: row.sha, lines: row.lines ?? [] }, { timeoutMs: 40_000 }).catch((e: unknown) => (hunksOf.delete(key), { error: textOf(why(e)) })))
  void hunksOf.get(key)!.then((diff) => note === me && draw(diff))
}
function closeCard({ card, draw }: Note) {
  if (!card?.matches(':popover-open')) return
  card.hidePopover()
  draw!()
}
/** Esc: closes the card, and from inside it goes back to the code. */
export function leaveCard(): boolean {
  if (!note?.card?.matches(':popover-open')) return false
  const inside = note.box!.contains(document.activeElement)
  closeCard(note)
  if (inside) note.back()
  return true
}
/** `diff`: undefined while it is read. */
function LineCard({ row, diff }: { row: HistoryRow; diff?: Diff }) {
  const read = diff && 'hunks' in diff ? diff : undefined
  return <>
    <div className="lh-what">
      <HistoryAuthor author={row.author} />
      <b>{row.author}</b>
      <span className="lh-meta">{agoTime(row.date)} (<time dateTime={row.date}>{new Date(row.date).toLocaleDateString(locale(), { dateStyle: 'medium' })}</time>)</span>
      <PullChip pull={row.pull} />
    </div>
    <b>{subjectOf(row)}</b>
    {read?.hunks.length ? <LinesDiff hunks={read.hunks} path={read.path} drawn /> : <p className="gh-hint">{diff && 'error' in diff ? t('history.diffFailed', { error: diff.error }) : t(diff ? 'history.noDiff' : 'history.diffReading')}</p>}
    <Btn className="btn sm" aria-keyshortcuts={ariaKey('lineHistory')} onClick={openNoted}>{t('history.open')} {keyOf('lineHistory') && <kbd>{keyOf('lineHistory')}</kbd>}</Btn>
  </>
}
