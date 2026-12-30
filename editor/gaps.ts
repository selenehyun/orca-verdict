// The lines a diff skips between two hunks, opened by the edges of the `@@` row or by its button in the line numbers (src/gaps.ts). Nothing is
// read, asked or counted before a press; how many lines are skipped is told by the hunks, once the file is near the screen.
import type { ReviewFile } from '../src/format'
import { shownOf } from '../src/form-spans'
import { sameReview } from '../src/merge'
import { allOpen, fits, type Gap, type GapEdge as Edge, gapsOf, openedEdge, openGaps, type Opened, outward, plainReason, pullWay, type PullWay, STEP } from '../src/gaps'
import { coded, locale, t } from '../src/i18n'
import * as monaco from '../vendor/monaco/monaco.js'
import type { ReactPortal } from '../vendor/react/react.js'
import { type CardZone, cutCards, fitHeight, foldsOf, h, lineHeight, redrawFile, roomIn, type Section, sections, syncScroll, wholeCard } from './diff'
import { drawRows, rowsOf } from './gap-row'
import { announce, lessMotion } from './github'
import { diffEl, focusMode, holdDiff, offerFeatureGuide, render, review, roomBelow, roomNow, setRoom, typography, usedFeatureGuide } from './main'
import { diffText, whereOf } from './walk'

/** What the person opened in a file, by gap. A new one for each change. `at`: the version of the file, `failed`: why a gap did not open, as it was told. */
export type Look = { at: string; side: 'old' | 'new'; text?: string[]; opened: ReadonlyMap<number, Opened>; failed: ReadonlyMap<number, string> }
const looks = new Map<string, Look>()
export const failure = (error: string) => t('gap.failed', { error: plainReason(error) })
/** The side to read, the same text in a gap: the old one is always a commit. A review that brings its text may have the new one only. */
const sideOf = ({ content }: ReviewFile) => (content && content.base === undefined && content.head !== undefined ? 'new' : 'old')
const sourceOf = (file: ReviewFile) => diffText(sideOf(file) === 'old' ? 'base' : 'head', file.path, review!)
const versionOf = (file: ReviewFile) => JSON.stringify([whereOf('base', file.path, review!).where, whereOf('head', file.path, review!).where, shownOf(file.hunks!)])

/** What is open in this file. A new commit closes its gaps. */
export function lookOf(file: ReviewFile): Look | undefined {
  const look = looks.get(file.path)
  return look && review && file.hunks && look.at === versionOf(file) ? look : undefined
}
/** The same as a key for what is drawn. */
export function gapSig(file: ReviewFile) {
  const look = lookOf(file)
  return look && (look.opened.size || look.failed.size) ? [...look.opened, ...look.failed, !!look.text, locale()] : 0
}

const drawnBy = new WeakMap<Look, { hunks: ReviewFile['hunks']; locale: string; file: ReviewFile }>()
/** The file with its opened lines as context, for what counts or shows lines. The review's own hunks stay the change alone. */
export function openedFile(file: ReviewFile, look = lookOf(file)): ReviewFile {
  if (!look || !file.hunks || look.at !== versionOf(file) || !(look.opened.size || look.failed.size)) return file
  const had = drawnBy.get(look)
  if (had?.hunks === file.hunks && had?.locale === locale()) return had!.file
  const now = openGaps(file, look.text ?? [], look.side, look.opened, (k, gap) => {
    const { size } = gap
    const error = look.failed.get(k)
    return error !== undefined ? `${failure(error)} ${file.hunks![k].header}` : allOpen(gap, look.opened.get(k) ?? NONE) ? t('gap.fold', { n: size }) : undefined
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

export const NONE: Opened = { top: 0, bottom: 0 }
const fileOf = (path: string) => review?.files.find((f) => f.path === path)
/** The button: opens what is left of the gap, or folds it. It waits for the text. */
export function press(path: string, k: number, byKey: boolean, afterRead = false) {
  settling?.()
  const [file, section] = [fileOf(path), sections.get(path)]
  const row = section?.gapRows?.rows.get(k)
  if (!file?.hunks || !row) return
  const had = lookOf(file)
  if (!had?.text) return waitForText(file, k, { run: () => press(path, k, byKey, true) })
  if (!afterRead && dragged?.section === section) return
  const opened = new Map(had.opened)
  const { top, bottom } = opened.get(k) ?? NONE
  const fold = top + bottom >= row.gap.size
  if (fold) opened.delete(k)
  else opened.set(k, { top: row.gap.size, bottom: 0 })
  looks.set(path, { ...had, opened, failed: new Map() })
  holdDiff()
  render()
  const s = sections.get(path)
  if (!byKey || fold || !s?.editor) return
  // As with a row of formatting changes: the first of its lines takes the focus.
  const editor = s.editor.getModifiedEditor()
  editor.setPosition({ lineNumber: s.sides.newNos.indexOf(row.gap.new + top) + 1, column: 1 })
  editor.focus()
}

/** A boundary past the last line includes the view zones below it. */
function boundaryY(editor: monaco.editor.ICodeEditor, line: number) {
  const last = editor.getModel()!.getLineCount()
  return line > last ? editor.getBottomForLineNumber(last, true) : editor.getTopForLineNumber(line)
}
function yOf(s: Section, line: number) {
  return s.track.getBoundingClientRect().top + boundaryY(s.editor!.getModifiedEditor(), line)
}
function bandAt(s: Section, k: number, edge: Edge) {
  const editor = s.editor!.getModifiedEditor()
  const line = s.sides.headers[k]!
  // The painted band ends at the line itself, even when a deletion or card follows it.
  return s.track.getBoundingClientRect().top + (edge === 'top' ? editor.getTopForLineNumber(line) : editor.getBottomForLineNumber(line))
}
/** The hunk that an edge opens from: where the one above ends, or the one below starts. */
function hunkAt(s: Section, k: number, edge: Edge, size: number) {
  const row = s.sides.headers[k]!
  const open = s.gaps?.opened.get(k) ?? NONE
  const all = allOpen({ size } as Gap, open)
  return yOf(s, edge === 'top' ? row - (all ? 0 : open.top) : row + (all ? size : open.bottom) + 1)
}
/** `room`: what is empty above the first file while an edge is dragged there: with nothing more to scroll, the edge would leave the pointer. */
let dragged: { section: Section; room: number; refit(): void; lose(): void } | undefined
// Here, as main.ts would hear it first otherwise and close the box that has the focus. One that ends a composition is not for the drag.
addEventListener('keydown', (e) => {
  if (!dragged || e.key !== 'Escape' || e.isComposing) return
  e.preventDefault()
  e.stopImmediatePropagation()
  dragged.lose()
}, true)
/** The release of an edge is a click of the pointer too, on whatever is there by then: a click outside to a popover, but no press on the page for main.ts,
 *  which would end a composition for it. */
let clicks = false
export const ofEdge = (e: MouseEvent) => clicks && !!e.detail
addEventListener('pointerdown', () => { clicks = false }, true)
/** Ends at once the short movement after a drag that left a card cut. */
let settling: (() => void) | undefined
const SETTLE_MS = 120
export const gapDragActive = (s: Section) => dragged?.section === s
export function refitGapDrag(editor: monaco.editor.ICodeEditor) {
  const diff = dragged?.section.editor
  if (diff && (editor === diff.getModifiedEditor() || editor === diff.getOriginalEditor())) dragged?.refit()
}
function scrollBy(s: Section, by: number) {
  if (!by) return
  const top = diffEl.scrollTop - (dragged?.room ?? 0) + by
  if (dragged) {
    dragged.room = Math.max(0, -top)
    ;(diffEl.firstElementChild as HTMLElement).style.marginTop = dragged.room ? `${dragged.room}px` : ''
  }
  if (dragged || settling) roomBelow(Math.max(0, top)) // a cut card makes the page shorter
  diffEl.scrollTop = Math.max(0, top)
  syncScroll(s)
}
/** Draws the file at once with another look, also while the pointer is down. What `stays` measures is where it was on screen, in the same frame. */
function change(path: string, at: string, stays: (s: Section) => number, to: Partial<Look>) {
  const [file, s] = [fileOf(path), sections.get(path)]
  if (!file?.hunks || !s?.editor || versionOf(file) !== at) return false
  const had = looks.get(path)
  looks.set(path, { side: sideOf(file), opened: new Map(), failed: new Map(), ...(had?.at === at ? had : {}), at, ...to })
  const was = stays(s)
  redrawFile(path)
  scrollBy(s, stays(s) - was)
  for (const side of [s.editor.getOriginalEditor(), s.editor.getModifiedEditor()]) side.render(true) // in one frame with what stands on the row
  return true
}

type Input = { run(): void; cancel?(): void }
type Read = { at: string; review: NonNullable<typeof review>; section: Section; split: boolean; focus: boolean; typography: typeof typography; inputs: Map<number, Input> }
const reading = new Map<string, Read>()
function dropRead(path: string, read: Read) {
  reading.delete(path)
  for (const input of read.inputs.values()) input.cancel?.()
  read.inputs.clear()
}
function sameView(read: Read, file: ReviewFile | undefined, s: Section | undefined) {
  return !diffEl.hidden && review && file?.hunks && s === read.section && !s.track.hidden && s.split === read.split
    && focusMode === read.focus && typography === read.typography && sameReview(read.review, review) && versionOf(file) === read.at
}
/** One read per file version. Each waiting band keeps its most recent input. */
function waitForText(file: ReviewFile, k: number, input: Input) {
  const { path } = file
  const s = sections.get(path)
  if (!review || !file.hunks || !s?.editor) return
  let read = reading.get(path)
  if (read && !sameView(read, file, s)) {
    dropRead(path, read)
    read = undefined
  }
  const prior = read?.inputs.get(k)
  if (!read) {
    const pending: Read = { at: versionOf(file), review, section: s, split: s.split, focus: focusMode, typography, inputs: new Map() }
    reading.set(path, read = pending)
    const source = sourceOf(file)
    void source.load().then((got) => {
      const side = sideOf(file)
      const text = got.text && !got.partial ? got.text.split('\n') : undefined
      const count = text ? text.length - Number(text.at(-1) === '') : 0
      const valid = text && fits(text, file.hunks!, side === 'old' ? 'oldNo' : 'newNo')
        && gapsOf(file.hunks!).every((gap) => !gap || gap[side] + gap.size - 1 <= count)
      if (!valid) source.forget(got)
      if (reading.get(path) !== pending) return
      const now = fileOf(path)
      if (!sameView(pending, now, sections.get(path)) || !pending.inputs.size) {
        dropRead(path, pending)
        showGaps()
        return
      }
      reading.delete(path)
      if (valid) {
        looks.set(path, { at: pending.at, side, opened: new Map(), failed: new Map(), ...lookOf(now!), text })
        for (const action of pending.inputs.values()) action.run()
      } else {
        const error = got.error || coded(text ? 'gap.other' : 'error.noSource')
        const failed = new Map(lookOf(now!)?.failed)
        for (const [band, action] of pending.inputs) {
          action.cancel?.()
          failed.set(band, error)
        }
        announce(failure(error))
        const band = pending.inputs.keys().next().value!
        change(path, pending.at, (s) => bandAt(s, band, 'top'), { failed })
      }
      showGaps()
    })
  }
  prior?.cancel?.()
  read.inputs.delete(k)
  read.inputs.set(k, input)
  showGaps()
}

/** An edge of a gap's row as it stands now. `show`: with so many lines open beside it; `held` while it is dragged. */
function edgeAt(path: string, k: number, edge: Edge) {
  settling?.()
  const file = fileOf(path)
  const s = sections.get(path)
  const gap = file?.hunks && gapsOf(file.hunks)[k]
  if (!gap || !s?.editor) return
  const at = versionOf(file)
  const open = lookOf(file)?.opened.get(k) ?? NONE
  const { top, bottom } = open
  const below = edge === 'bottom'
  const [from, most] = below ? [bottom, gap.size - top] : [top, gap.size - bottom]
  const hunk = (now: Section) => hunkAt(now, k, edge, gap.size)
  const band = (now: Section) => bandAt(now, k, edge)
  const ready = () => {
    const look = looks.get(path)
    return look?.at === at && !!look.text
  }
  /** The number of the line that the edge is at with `n` lines, in the numbers of the new side. */
  const lineNo = (n: number) => below ? gap.new + gap.size - n : gap.new + n - 1
  const show = (n: number, held?: true, way?: PullWay, stays?: (s: Section) => number) => {
    if (!ready()) return false
    const opened = new Map(looks.get(path)?.at === at ? looks.get(path)!.opened : [])
    if (n || held || top + bottom - from) opened.set(k, { ...openedEdge(open, edge, n, way), ...(held && { held }) })
    else opened.delete(k)
    // All open, the row goes above its lines: the line beside the edge stays.
    const anchor = way === outward(edge) ? band : hunk
    if (!change(path, at, stays ?? (!held && n === most ? (now) => yOf(now, now.sides.newNos.indexOf(lineNo(n)) + 1) : anchor), { opened, failed: new Map() })) return false
    return true
  }
  return { s, file, at, from, most, open, show, lineNo, band, hunk, ready, fits: (n: number) => Math.max(0, Math.min(most, n)) }
}
function openedByPress(path: string, k: number, edge: Edge, on: NonNullable<ReturnType<typeof edgeAt>>) {
  const n = on.fits(on.from + STEP)
  if (n === on.from || !on.show(n) || n === on.most) return
  offerFeatureGuide('gap', () => {
    const bar = sections.get(path)?.gapRows?.rows.get(k)?.bars[edge]
    if (!bar?.isConnected || bar.hidden) return
    const rect = bar.getBoundingClientRect()
    return new DOMRect(rect.right - 20, rect.top, 20, rect.height)
  })
}
/** As Monaco has it between unchanged regions: line by line with the pointer, and 20 lines for a press without a drag. But Monaco counts rows
 *  from where the drag began, and its edge leaves the pointer at the first line that wraps. Here every frame measures where the edge is and shows
 *  as many lines as bring it nearest to the pointer, whatever moved it: a wrapped line, a card, the wheel, a late text. */
export function drag(e: PointerEvent, path: string, k: number, edge: Edge, bar: HTMLElement) {
  const on = !e.button && !dragged && edgeAt(path, k, edge)
  if (!on) return
  e.preventDefault()
  e.stopPropagation()
  const { s, at, most } = on
  let way = pullWay(on.open, edge, 0)
  const apart = () => way === outward(edge)
  const held = e.target as HTMLElement
  const [top, page] = [diffEl.firstElementChild as HTMLElement, roomNow()]
  let shown = review
  const view = () => [typography, focusMode, s.split]
  const was = view()
  held.setPointerCapture(e.pointerId) // keeps the cursor of the edge too
  hold(path, k, edge)
  const row = lineHeight()
  let [n, pointer, moved, frame] = [on.from, e.clientY, false, 0]
  /** The next line, where it is higher than a row and stays closed as the edge is nearer without it. `columns`: how many characters Monaco then had
   *  in a row on each side, which it finds out later than the page has another width or the font is there. */
  let next: { n: number; height: number; columns: string } | undefined
  /** Where the edge is on screen with the first `m` of the open lines. */
  const edgeOf = (m: number) => yOf(s, s.sides.headers[k]! + (edge === 'top' ? m - n : n - m + 1))
  let spacer = 0
  let inwardShift = 0
  const hunk = () => on.hunk(s) - (edge === 'top' && !n ? spacer : 0)
  const gapEdge = () => edgeOf(n) - (edge === 'bottom' ? spacer : 0)
  const handle = () => apart() ? hunk() : gapEdge()
  let grip = 0
  let lateGrip = false
  const offset = (at: number) => {
    const bound = bar.getBoundingClientRect()
    bar.style.setProperty('--grip', `${at - (bound.top + bound.height / 2)}px`)
  }
  let zones: [monaco.editor.ICodeEditor, string][] = []
  /** Changes heights in one frame, with what `anchor` measures where it is on screen. */
  const keep = (anchor: () => number, change: () => void) => {
    const still = sections.get(path) === s && s.sides.headers[k] ? anchor() : undefined
    change()
    fitHeight(s, true)
    if (still !== undefined) scrollBy(s, anchor() - still)
    for (const side of [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()]) side.render(true)
  }
  const still = () => apart() ? on.band(s) : hunk()
  const spacing = (px: number, anchor = still) => {
    if (spacer === px || !s.editor?.getModifiedEditor().getModel()) return
    keep(anchor, () => {
      for (const [ed, id] of zones) ed.changeViewZones((a) => a.removeZone(id))
      zones = []
      spacer = px
      if (px) {
        const header = s.sides.headers[k]!
        const mod = s.editor!.getModifiedEditor()
        const old = s.editor!.getOriginalEditor()
        const twin = s.sides.pairs.find(([, line]) => line === header)?.[0]
        const after = (line: number) => edge === 'top' ? line - 1 : line
        const rows: [monaco.editor.ICodeEditor, number][] = [[mod, after(header)]]
        if (s.split && twin) rows.push([old, after(twin)])
        for (const [ed, afterLineNumber] of rows) ed.changeViewZones((a) => {
          zones.push([ed, a.addZone({ afterLineNumber, heightInPx: px, domNode: h('div', {}) })])
        })
      }
    })
  }
  /** The model line of the edge with `m` of the open lines. */
  const lineOf = (m: number) => s.sides.headers[k]! + outward(edge) * (n - m + 1)
  /** The upper edge's cards are all above its row: one of a finding that goes on below it is no part of the drag. */
  const beside = () => s.cardZones.map((x) => x.zone).filter((x) => edge === 'bottom' || x.at < s.sides.headers[k]!)
  /** The cards that come with the line of the edge at `m`. One that stood on the line before and only goes along with its last line is not cut. */
  const cardsOf = (m: number) => m ? beside().filter((x) => (edge === 'top' ? x.from : x.at) === lineOf(m)) : []
  const tall = (cards: CardZone[]) => cards.reduce((px, x) => px + wholeCard(x), 0)
  const hidden = (cards = cardsOf(n)) => cards.reduce((px, x) => px + x.cut, 0)
  const cut = (px: number, cards = cardsOf(n), anchor = still) => {
    const to = Math.max(0, Math.min(tall(cards), Math.round(px)))
    if (to !== hidden(cards)) keep(anchor, () => cutCards(s, cards, to))
  }
  const show = (to: number) => {
    spacing(0)
    return on.show((n = to), true, way)
  }
  const scrollEdge = () => {
    if (!moved || !way || apart() || !on.ready()) return 0
    const { top, height } = roomIn(s, true)
    const out = Math.min(0, pointer - top - row) || Math.max(0, pointer - top - height + row)
    return out * (pointer - e.clientY) < 0 ? 0 : out
  }
  const paintedBand = () => {
    const rect = bar.parentElement!.getBoundingClientRect()
    return edge === 'top' ? rect.top : rect.bottom
  }
  const fitEdge = () => {
    if (!here()) return leave()
    if (!moved || !way || !on.ready()) return
    const { top, height } = roomIn(s, true)
    const cursor = Math.max(top, Math.min(top + height, pointer))
    const goal = cursor - grip
    const automatic = !!scrollEdge()
    const columns = [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()].map((ed) => ed.getLayoutInfo().viewportColumn).join()
    const natural = (m: number) => {
      const boundary = edgeOf(m)
      if (!apart()) return boundary - inwardShift - (edge === 'top' && m === n ? spacer : 0)
      return hunk() - (boundary - edgeOf(n)) - (edge === 'bottom' || m === n ? outward(edge) * spacer : 0)
    }
    /** The same with whole cards, and with those that go along to the last line of their finding. */
    const full = (m: number) => {
      const along = edge === 'top' && m < n ? tall(beside().filter((x) => x.from <= lineOf(m) && x.at > lineOf(m))) : 0
      return natural(m) + way! * (m === n ? hidden() : along)
    }
    const short = way * (goal - full(n))
    // Enough lines, as each is a row at least; then those of them that fit.
    const nextHeight = next?.n === n && next.columns === columns ? next.height : row
    if (n < most && (apart() ? short >= nextHeight : short > nextHeight / 2) && !show(on.fits(n + Math.ceil(short / row)))) return end()
    let [fit, over, hide] = [0, n, 0]
    while (fit < over) {
      const mid = (fit + over + 1) >> 1
      if (way * (goal - full(mid)) >= 0) fit = mid
      else over = mid - 1
    }
    if (fit < n) {
      const [left, step, cards] = [way * (goal - full(fit)), Math.abs(full(fit + 1) - full(fit)), tall(cardsOf(fit + 1))]
      const height = step - cards // of the line alone: its cards follow it, by the pixel
      if ((cards && left >= height) || (!apart() && left > height / 2)) {
        fit++
        hide = Math.min(cards, step - left)
      } else next = { n: fit, height, columns }
      if (fit !== n && !show(fit)) return end()
    }
    cut(hide)
    if (hide) cut(hidden() + way * (natural(n) - goal))
    // The whole lines and the remaining fraction both move the code with the pointer.
    spacing(automatic || n === most || hide ? 0 : Math.max(0, Math.round(way * (goal - natural(n)))))
    if (!apart()) {
      // A card can make the step taller than the code line we snapped to.
      const ed = s.editor!.getModifiedEditor()
      const line = s.sides.headers[k]! + outward(edge)
      const half = n ? (ed.getBottomForLineNumber(line) - ed.getTopForLineNumber(line)) / 2 : 0
      const shift = n ? way * Math.min(0, way * (goal - natural(n)) + half) : 0
      // At a scrolling edge, fit the painted band after layout. Keep only the scroll that actually moved it.
      const position = lateGrip && !automatic ? () => handle() + grip : paintedBand
      const before = position()
      scrollBy(s, automatic || lateGrip ? before - cursor : inwardShift - shift)
      inwardShift += position() - before
    }
    if (apart() && n < most && !hide) {
      // A reanchored card can change the height after the line count was chosen.
      const slack = () => way! * (goal - handle())
      if (n && spacer + slack() < -1) {
        const tooFar = handle()
        if (!show(n - 1)) return end()
        next = { n, height: Math.max(row, way * (tooFar - handle())), columns }
      }
      spacing(Math.max(0, Math.round(spacer + slack())))
    }
    offset(lateGrip ? cursor : automatic ? paintedBand() : handle() + grip)
  }
  let fitting = false
  const settle = () => {
    if (fitting) return
    fitting = true
    try { fitEdge() } finally { fitting = false }
  }
  /** Advance the line choice at the viewport edge. The fitted band moves the real scroll after layout. */
  const along = () => {
    const out = scrollEdge()
    if (!out || !way) return
    const opens = out * way > 0
    if (opens ? n === most && !hidden() : !n || (out < 0 ? !diffEl.scrollTop : diffEl.scrollTop + diffEl.clientHeight >= diffEl.scrollHeight - 1)) return
    inwardShift += Math.sign(out) * Math.ceil(Math.min(row / 2, Math.abs(out) / 8))
  }
  /** Still the same row of the same version in the same view: the page can be drawn anew, or look otherwise, under the pointer. */
  const here = () => {
    if (!bar.checkVisibility() || sections.get(path) !== s || view().some((x, i) => x !== was[i])) return false
    if (shown === review) return true
    const file = fileOf(path)
    if (!shown || !review || !file?.hunks || !sameReview(shown, review) || versionOf(file) !== at) return false
    shown = review
    return true
  }
  const tick = () => {
    frame = requestAnimationFrame(tick)
    if (here()) along()
    settle()
  }
  const stop = new AbortController()
  /** However the drag ends: nothing of it stays, neither the pointer nor the room it made above and below the files. */
  const end = (below = page) => {
    stop.abort()
    cancelAnimationFrame(frame)
    if (dragged !== tracking) return
    spacing(0)
    cut(0, cardsOf(n), hunk)
    if (held.hasPointerCapture(e.pointerId)) held.releasePointerCapture(e.pointerId)
    hold(path, k)
    bar.style.removeProperty('--grip')
    top.style.marginTop = ''
    setRoom(below)
    dragged = undefined
  }
  /** The drag is over and the lines that are open stay. A cut card opens when half of it shows, or half of the pane where it is taller, and else
   *  closes with its line. The code that the edge was pulled from stays where it is, the rest moves there with the card. */
  const leave = () => {
    const [line, height, out, to] = [cardsOf(n)[0]?.at, tall(cardsOf(n)), hidden(), moved ? way : undefined]
    const opens = height - out >= Math.min(height, roomIn(s, true).height) / 2
    const row = out && s.editor!.getModifiedEditor().getBottomForLineNumber(line!) - s.editor!.getModifiedEditor().getTopForLineNumber(line!)
    end(out ? roomNow() : page) // the way to a whole card still needs that room
    if (!out) return void on.show(n, undefined, to)
    const no = on.lineNo(n)
    /** All open, the row goes above its lines. */
    const at = () => s.sides.newNos.indexOf(no) + 1
    const place = opens ? () => yOf(s, at() + (edge === 'bottom' ? 1 : 0)) : hunk
    const cards = () => s.cardZones.map((x) => x.zone).filter((x) => x.at === at() && (edge === 'bottom' || x.from === at()))
    const total = opens ? out : height - out + row
    const put = (px: number) => {
      if (opens) return cut(px, cards(), place)
      if (px >= row) return cut(height - px + row, cards(), place)
      if (on.lineNo(n) === no) on.show(--n, true, way, place)
      spacing(Math.round(px), place)
    }
    const done = () => {
      cancelAnimationFrame(frame)
      if (sections.get(path) === s && s.editor) {
        put(0)
        if (!opens) on.show(n, undefined, to, place)
      }
      settling = undefined
      roomBelow(diffEl.scrollTop)
    }
    settling = done
    if (opens) on.show(n, undefined, to, place)
    const start = performance.now()
    const go = () => {
      const left = 1 - (performance.now() - start) / SETTLE_MS
      if (left <= 0 || dragged || sections.get(path) !== s) return done()
      put(total * left * left)
      frame = requestAnimationFrame(go)
    }
    if (lessMotion()) done()
    else go()
  }
  const lose = () => {
    if (released || stop.signal.aborted) return
    const read = reading.get(path)
    if (read?.inputs.get(k) === input) read.inputs.delete(k)
    leave()
    showGaps()
  }
  let refitQueued = false
  const refit = () => {
    if (!moved || fitting || refitQueued) return
    refitQueued = true
    // Wait for both Monaco zone transactions, but refit before this frame paints.
    queueMicrotask(() => {
      refitQueued = false
      if (stop.signal.aborted) return
      next = undefined
      settle()
    })
  }
  const tracking = { section: s, room: 0, refit, lose }
  dragged = tracking
  frame = requestAnimationFrame(tick)
  const listen = (type: 'pointermove' | 'pointerup' | 'lostpointercapture', then: (e: PointerEvent) => void) => held.addEventListener(type, (to) => { if (to.pointerId === e.pointerId) then(to) }, { signal: stop.signal })
  let released = false
  let atRelease = 0
  const release = () => {
    settle()
    if (stop.signal.aborted) return
    if (moved) {
      if (n !== on.from) usedFeatureGuide('gap')
      return leave()
    }
    end()
    openedByPress(path, k, edge, on)
  }
  const input: Input = {
    cancel: end,
    run: () => {
      if (stop.signal.aborted) return
      if (!released) {
        lateGrip = true
        settle()
      } else if (!moved) {
        end()
        openedByPress(path, k, edge, on)
      } else {
        const active = dragged
        const [margin, room] = [top.style.marginTop, roomNow()]
        // Another band or a scroll may have moved the row after this gesture ended.
        pointer += handle() - atRelease
        dragged = tracking
        release()
        dragged = active
        top.style.marginTop = margin
        setRoom(room)
        active?.refit()
      }
    },
  }
  let waiting = false
  const load = () => {
    if (waiting) return
    waiting = true
    waitForText(on.file, k, input)
  }
  listen('pointermove', (to) => {
    if (released) return
    lateGrip = false
    pointer = to.clientY
    way = pullWay(on.open, edge, pointer - e.clientY, way)
    if (!moved && Math.abs(pointer - e.clientY) > 2) {
      grip = e.clientY - handle()
      moved = true
    }
    if (on.ready()) settle()
    else if (moved) load()
  })
  listen('pointerup', (to) => {
    released = clicks = true
    if (moved) pointer = to.clientY
    if (on.ready()) release()
    else {
      atRelease = handle()
      cancelAnimationFrame(frame)
      hold(path, k)
      dragged = undefined
      load()
    }
  })
  listen('lostpointercapture', lose)
}
/** The same by keyboard: the arrows move the edge a line, Page Up and Down 20, Home and End show none or all of the lines. */
export function slide(e: KeyboardEvent, path: string, k: number, edge: Edge) {
  const by = { ArrowDown: 1, ArrowUp: -1, PageDown: STEP, PageUp: -STEP, Home: -Infinity, End: Infinity }[e.key]
  if (!by || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  e.preventDefault()
  e.stopPropagation()
  if (!dragged || reading.has(path)) slideEdge(path, k, edge, by)
}
function slideEdge(path: string, k: number, edge: Edge, by: number) {
  const on = edgeAt(path, k, edge)
  if (!on) return
  const n = on.fits(on.from + (Number.isFinite(by) ? by * -outward(edge) : by))
  if (!on.ready() && (n !== on.from || reading.get(path)?.inputs.has(k))) {
    return waitForText(on.file, k, { run: () => slideEdge(path, k, edge, by) })
  }
  if (n === on.from || !on.show(n)) return
  usedFeatureGuide('gap')
  // End can move focus to the row button, and an extended handle can be far from its row.
  const active = document.activeElement
  if (!active || !on.s.gapRows?.rows.get(k)?.box.contains(active)) return
  const rect = active.getBoundingClientRect()
  const { top, height } = roomIn(on.s, true)
  scrollBy(on.s, Math.min(0, rect.top - top) || Math.max(0, rect.bottom - top - height))
}

/** A screen reader's press on an edge, which has no pointer: as a press by mouse without a drag. */
export function step(path: string, k: number, edge: Edge) {
  const on = (!dragged || reading.has(path)) && edgeAt(path, k, edge)
  if (!on) return
  if (on.ready()) openedByPress(path, k, edge, on)
  else waitForText(on.file, k, { run: () => openedByPress(path, k, edge, on) })
}

/** What stands on the row of a gap (gap-row.tsx): its elements stay as long as the row does. */
export type Row = { gap: Gap; line: number; box: HTMLElement; bars: Record<Edge, HTMLElement>; own: HTMLElement; dragging?: Edge }
export type GapRows = { key: unknown[]; rows: Map<number, Row>; view?: ReactPortal; /** Only in a file that skips lines. */ on?: { bands: monaco.editor.IEditorDecorationsCollection[]; fold(): void } }
/** Before the first hunk there is no code to go on from. All open, the button folds them. */
export const edgeGone = (gap: Gap, k: number, open: Opened, edge: Edge) => (edge === 'top' && !k) || allOpen(gap, open)
function view(path: string, s: Section, drawn: GapRows) {
  for (const [k, { gap, bars, own }] of drawn.rows) for (const edge of ['top', 'bottom'] as const) {
    if (bars[edge] && bars[edge] === document.activeElement && edgeGone(gap, k, s.gaps?.opened.get(k) ?? NONE, edge)) own.focus({ preventScroll: true })
  }
  drawn.view = rowsOf(path, s, drawn.rows, reading.get(path)?.inputs)
}
let views = 0
function drawViews() {
  const all = [...sections.values()].flatMap((s) => s.gapRows?.view ?? [])
  views = all.length
  drawRows(all)
}
/** Which edge the pointer has, if any. */
function hold(path: string, k: number, edge?: Edge) {
  const s = sections.get(path)
  const row = s?.gapRows?.rows.get(k)
  if (!s || !row) return
  row.dragging = edge
  view(path, s, s.gapRows!)
  drawViews()
}

const seen = new WeakSet<Element>()
let observer: IntersectionObserver | undefined
/** A screen before the file comes into view. Made at its first use, as in forms.tsx. */
const near = () => observer ??= new IntersectionObserver((entries) => {
  const came = entries.filter((x) => x.isIntersecting)
  for (const { target } of came) (seen.add(target), observer!.unobserve(target))
  if (came.length) showGaps()
}, { root: diffEl, rootMargin: '100% 0px' })

function follow(s: Section, rows: GapRows['rows']): NonNullable<GapRows['on']> {
  const editor = s.editor!
  const [old, now] = [editor.getOriginalEditor(), editor.getModifiedEditor()]
  const place = () => {
    for (const { box, line, bars } of rows.values()) {
      if (line > now.getModel()!.getLineCount()) continue // the text is being replaced: showGaps comes after it
      const top = now.getTopForLineNumber(line)
      box.style.transform = `translateY(${top - now.getScrollTop()}px)`
      const bottom = now.getBottomForLineNumber(line)
      box.style.height = `${bottom - top}px`
      for (const edge of ['top', 'bottom'] as const) {
        const bar = bars[edge]
        const n = Number(bar.ariaValueNow)
        const delta = bar.classList.contains('extended') && !bar.hidden ? boundaryY(now, edge === 'top' ? line - n : line + n + 1) - (edge === 'top' ? top : bottom) : 0
        bar.style.setProperty('--rest', `${delta}px`)
      }
    }
  }
  /** Focus view can fold the row away. */
  const fold = () => {
    const folds = focusMode ? foldsOf(editor) : []
    for (const { box, line } of rows.values()) box.hidden = folds.some(([from, to]) => line >= from && line < to)
    place()
  }
  now.onDidChangeHiddenAreas(fold)
  now.onDidScrollChange(place)
  now.onDidLayoutChange(place)
  now.onDidContentSizeChange(place)
  now.onDidChangeViewZones(() => {
    place()
    refitGapDrag(now)
  })
  return { bands: [old, now].map((side) => side.createDecorationsCollection()), fold }
}

/** Draws the row of each gap: its band, its edges and its buttons. Cheap when nothing changed. */
export function showGaps() {
  for (const [path, read] of reading) {
    if (sameView(read, fileOf(path), sections.get(path))) continue
    dropRead(path, read)
  }
  if (!review || diffEl.hidden) return
  const changed: [Section, GapRows][] = []
  for (const [path, s] of sections) {
    if (!s.editor) continue
    if (!seen.has(s.section)) {
      near().observe(s.section)
      continue
    }
    const waiting = reading.get(path)?.inputs
    const key = [waiting ? [...waiting.keys()].join() : '', s.sides, s.split, locale(), typography]
    const drawn: GapRows = s.gapRows ??= { key: [], rows: new Map() }
    if (key.every((x, i) => x === drawn.key[i])) continue
    drawn.key = key
    const { rows } = drawn
    const gaps = gapsOf(fileOf(path)?.hunks ?? [])
    for (const k of rows.keys()) if (!gaps[k] || !s.sides.headers[k]) rows.delete(k)
    gaps.forEach((gap, k) => {
      const line = s.sides.headers[k]
      if (gap && line) rows.set(k, Object.assign(rows.get(k) ?? { bars: {} } as Row, { gap, line }))
    })
    if (!rows.size && !drawn.on) continue
    view(path, s, drawn)
    changed.push([s, drawn])
  }
  // Also when a file has left the review: its rows go with it.
  if (changed.length || views !== [...sections.values()].filter((s) => s.gapRows?.view).length) drawViews()
  for (const [s, drawn] of changed) {
    const { bands, fold } = drawn.on ??= follow(s, drawn.rows)
    // Over the grey of every `@@` row.
    const lines = new Set([...drawn.rows.values()].map((x) => x.line))
    const band = (line: number) => ({ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'gap-row', marginClassName: 'gap-row', zIndex: 1 } })
    bands[0].set(s.split ? s.sides.pairs.filter(([, now]) => lines.has(now)).map(([was]) => band(was)) : [])
    bands[1].set([...lines].map(band))
    fold()
  }
}
