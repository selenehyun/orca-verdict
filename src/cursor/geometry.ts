// The cursor's geometry and motion, as plain math: where each form sits for a target rect, the two
// springs, and code-line rects from Monaco's numbers. Pure, so it is tested without a screen.
import { t } from '../i18n'
import type { Form } from './cue'

export type Rect = { x: number; y: number; w: number; h: number }
/** Everything a form is: one box (position, size, four corner radii, fill alpha) and its opacity. */
export type Shape = { x: number; y: number; w: number; h: number; r1: number; r2: number; r3: number; r4: number; fill: number; op: number }
export const SHAPE_KEYS = ['x', 'y', 'w', 'h', 'r1', 'r2', 'r3', 'r4', 'fill', 'op'] as const

/** Position is stiff (≈220 ms, no overshoot); shape is soft (≈380 ms, ≈6% overshoot): the body
 *  lands first and the shape settles after it, which reads as liquid without a gooey filter. */
export const SPRING = { position: { k: 520, c: 40 }, shape: { k: 320, c: 22 } } as const
export const springOf = (key: (typeof SHAPE_KEYS)[number]) => (key === 'x' || key === 'y' || key === 'op' ? SPRING.position : SPRING.shape)

export type SpringState = { v: number; vel: number; t: number }
/** One semi-implicit Euler step (mass 1); dt in seconds, capped so a stalled frame cannot explode. */
export function stepSpring(s: SpringState, p: { k: number; c: number }, dt: number): void {
  const h = Math.min(dt, 0.032)
  const a = -p.k * (s.v - s.t) - p.c * s.vel
  s.vel += a * h
  s.v += s.vel * h
}
/** At rest: close enough that stopping the frame loop shows no jump. */
export const isSettled = (s: SpringState) => Math.abs(s.v - s.t) < 0.1 && Math.abs(s.vel) < 0.1

export const LABEL_H = 30
export const POINTER = 18
export const IDLE = 10
const PAD = 6
const EDGE = 12

/** Where a label goes for a target: above it when there is room, else below; its sharp corner
 *  (top-left, or top-right when flipped at the right edge) stays on the point it speaks for. */
export function placeLabel(target: Rect, width: number, view: Rect, height = LABEL_H): { x: number; y: number; flip: boolean } {
  const px = target.x + Math.min(24, target.w / 2)
  const above = target.y - height - 8
  const y = above >= view.y + 4 ? above : Math.min(target.y + target.h + 8, view.y + view.h - height - 4)
  const flip = px + width > view.x + view.w - EDGE
  const x = flip ? Math.max(view.x + EDGE, px - width) : Math.max(view.x + EDGE, px)
  return { x, y, flip }
}

/** A label reads as a short note: one line up to LABEL_MAX_W, then wrapped words up to LABEL_MAX_LINES (the CSS clamps the rest with an ellipsis). */
export const LABEL_MAX_W = 320
export const LABEL_LINE_H = 17
export const LABEL_MAX_LINES = 4
const LABEL_PAD = 28 // the words' side padding
/** The label's box for its words: `measure` gives a string's width, `extra` what follows the words (the step counter, the busy dot). */
export function labelBox(text: string, measure: (s: string) => number, extra = 0): { w: number; h: number; lines: number } {
  const one = measure(text) + extra + LABEL_PAD
  if (one <= LABEL_MAX_W) return { w: Math.ceil(one), h: LABEL_H, lines: 1 }
  const inner = LABEL_MAX_W - LABEL_PAD
  let lines = 1
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && measure(next) > inner) {
      lines++
      line = word
    } else line = next
    // A run without spaces (CJK) wider than a line breaks inside itself.
    const w = measure(line)
    if (w > inner) {
      lines += Math.ceil(w / inner) - 1
      line = ''
    }
  }
  if (extra && line && measure(line) + extra > inner) lines++
  lines = Math.min(LABEL_MAX_LINES, lines)
  return { w: LABEL_MAX_W, h: lines === 1 ? LABEL_H : lines * LABEL_LINE_H + 12, lines }
}

export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** The first spot whose w×h box stays inside `view` and clear of every `avoid` rect; when none is,
 *  the first spot pulled into the view. */
export function placeClear(spots: { x: number; y: number }[], w: number, h: number, view: Rect, avoid: Rect[]): { x: number; y: number } {
  const inView = (s: { x: number; y: number }) => s.x >= view.x && s.y >= view.y && s.x + w <= view.x + view.w && s.y + h <= view.y + view.h
  const ok = spots.find((s) => inView(s) && !avoid.some((a) => overlaps({ x: s.x, y: s.y, w, h }, a)))
  const s = ok ?? spots[0]!
  return { x: Math.max(view.x, Math.min(s.x, view.x + view.w - w)), y: Math.max(view.y, Math.min(s.y, view.y + view.h - h)) }
}

/** Code a box speaks about: `text` is the target lines' own text (to the longest line's end), `line`
 *  one line's height, `avoid` what else must stay visible (other code, removed lines, cards, finding
 *  rows, the other box). */
export type Beside = { text: Rect; line: number; avoid: Rect[] }

/** Spots beside code: the row spots after the text on the first line (centred, bottom- and
 *  top-aligned, so a card right above or below is cleared) and the last line, then above or below
 *  the lines at the view's right edge for text that runs too far right. */
export function besideSpots(b: Beside, w: number, h: number, view: Rect, gap = 12): { row: { x: number; y: number }[]; edge: { x: number; y: number }[] } {
  const x = b.text.x + b.text.w + gap
  const first = b.text.y
  const last = b.text.y + b.text.h - b.line
  const right = view.x + view.w - w - EDGE
  return {
    row: [
      { x, y: Math.round(first + (b.line - h) / 2) },
      { x, y: first + b.line - h },
      { x, y: first },
      { x, y: Math.round(last + (b.line - h) / 2) }
    ],
    edge: [
      { x: right, y: b.text.y - h - 4 },
      { x: right, y: b.text.y + b.text.h + 4 }
    ]
  }
}

/** A box of w×h beside code, clear of that code and of everything in `avoid`: each row spot slides
 *  right past what it touches (a longer line just above, the other box), and the one that ends up
 *  closest to the code wins; the edge spots only when no row spot fits in the view. */
export function placeBeside(b: Beside, w: number, h: number, view: Rect, gap = 12): { x: number; y: number } {
  const avoid = [b.text, ...b.avoid]
  const spots = besideSpots(b, w, h, view, gap)
  const slid = spots.row.flatMap((s) => {
    let x = s.x
    for (let i = 0; i <= avoid.length; i++) {
      const a = avoid.find((r) => overlaps({ x, y: s.y, w, h }, r))
      if (!a) return s.y >= view.y && s.y + h <= view.y + view.h && x + w <= view.x + view.w ? [{ x, y: s.y }] : []
      x = a.x + a.w + gap
    }
    return []
  })
  if (slid.length) return slid.reduce((m, s) => (s.x < m.x ? s : m))
  return placeClear([...spots.edge, spots.row[0]!], w, h, view, avoid)
}

/** The box values of each form for a target. `text` width only matters for labels. */
export function shapeFor(form: Form, target: Rect, view: Rect, opts: { labelWidth?: number; labelHeight?: number; edge?: 'top' | 'bottom'; beside?: Beside } = {}): Shape & { flip?: boolean } {
  switch (form) {
    case 'pointer': {
      // 18px teardrop whose sharp top-left corner is the point: just under the target's middle.
      const x = Math.min(target.x + Math.min(target.w / 2, 40), view.x + view.w - POINTER - 4)
      const y = Math.min(target.y + target.h - 6, view.y + view.h - POINTER - 4)
      return { x, y, w: POINTER, h: POINTER, r1: 3, r2: 9, r3: 9, r4: 9, fill: 1, op: 1 }
    }
    case 'label': {
      const w = opts.labelWidth ?? 120
      const h = opts.labelHeight ?? LABEL_H
      const r = Math.min(15, h / 2)
      if (opts.beside) {
        const p = placeBeside(opts.beside, w, h, view)
        return { x: p.x, y: p.y, w, h, r1: r, r2: r, r3: r, r4: r, fill: 1, op: 1 }
      }
      const p = placeLabel(target, w, view, h)
      return { x: p.x, y: p.y, w, h, r1: p.flip ? r : 3, r2: p.flip ? 3 : r, r3: r, r4: r, fill: 1, op: 1, flip: p.flip }
    }
    case 'ring':
    case 'spotlight':
      // Wraps the target; the fill drains so the drop opens into a ring.
      return { x: target.x - PAD, y: target.y - PAD, w: target.w + PAD * 2, h: target.h + PAD * 2, r1: 10, r2: 10, r3: 10, r4: 10, fill: 0, op: 1 }
    case 'highlight':
      // Lands flat at the start of the text (6px wide); the sweep widens it after.
      return { x: target.x - 2, y: target.y + 1, w: 6, h: Math.max(4, target.h - 2), r1: 3, r2: 3, r3: 3, r4: 3, fill: 0.35, op: 1 }
    case 'scroll-hint': {
      const top = opts.edge === 'top'
      if (opts.labelWidth) {
        // A guide with words: a pill pinned at the edge, centred, that never leaves the view.
        const w = Math.min(opts.labelWidth, view.w - EDGE * 2)
        return { x: view.x + (view.w - w) / 2, y: top ? view.y + 10 : view.y + view.h - LABEL_H - 14, w, h: LABEL_H, r1: 15, r2: 15, r3: 15, r4: 15, fill: 0.95, op: 1 }
      }
      return { x: view.x + view.w / 2 - 16, y: top ? view.y + 10 : view.y + view.h - 58, w: 32, h: 48, r1: 16, r2: 16, r3: 16, r4: 16, fill: 0.95, op: 1 }
    }
    case 'idle':
      // A 10px dot parked in the margin at the target's top-left: a fixed home, it never wanders.
      return { x: Math.max(view.x + 4, target.x - 18), y: target.y + 10, w: IDLE, h: IDLE, r1: 5, r2: 5, r3: 5, r4: 5, fill: 0.75, op: 1 }
  }
}

/**
 * A code line range on screen. `box` is the editor's client rect; `startTop`/`endTop` are
 * `getScrolledVisiblePosition` tops (already scrolled) and `lineHeight` its height; the range spans
 * the text area from `contentLeft` to the editor's right edge.
 */
/** The shown cue's target moved (scroll, layout): `shift` it along without a new start, or `present`
 *  it again when its form, size or words changed. Neither starts another cue. */
export function followStep(was: { form: Form; rect: Rect; text?: string }, now: { form: Form; rect: Rect; text?: string }): 'shift' | 'present' {
  return now.form !== was.form || now.text !== was.text || Math.abs(now.rect.w - was.rect.w) > 1 || Math.abs(now.rect.h - was.rect.h) > 1 ? 'present' : 'shift'
}

export function linesRect(box: Rect, startTop: number, endTop: number, lineHeight: number, contentLeft: number): Rect {
  return { x: box.x + contentLeft, y: box.y + startTop, w: Math.max(0, box.w - contentLeft - 8), h: endTop - startTop + lineHeight }
}

/** Where a rect is relative to a viewport: in view (any part showing), or off the top or bottom. */
export function edgeOf(r: Rect, view: Rect): 'top' | 'bottom' | null {
  if (r.y + r.h <= view.y) return 'top'
  if (r.y >= view.y + view.h) return 'bottom'
  return null
}

/** Distance from a point to a box's edge (0 inside): for stepping aside from the person's pointer. */
export function distanceTo(px: number, py: number, r: Rect): number {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w))
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h))
  return Math.hypot(dx, dy)
}

/** A guide's target is reached once its start is in view with a little of it showing (a sliver
 *  at the edge is not there yet). */
export function reached(r: Rect, view: Rect): boolean {
  return r.y >= view.y - 1 && r.y + Math.min(r.h, 40) <= view.y + view.h + 1
}

/** Which way a guide's target lies and how far (px) the view must still scroll. */
export function towards(r: Rect, view: Rect): { edge: 'top' | 'bottom'; px: number } {
  return r.y < view.y ? { edge: 'top', px: view.y - r.y } : { edge: 'bottom', px: Math.max(0, r.y + Math.min(r.h, 40) - (view.y + view.h)) }
}

/** The distance a guide shows: whole files away, else file lines away (`lines`, when the code in
 *  view is the target's file), else screen rows estimated from pixels. */
export function distanceText(edge: 'top' | 'bottom', px: number, lineHeight: number, files = 0, lines?: number): string {
  const arrow = edge === 'top' ? '↑' : '↓'
  if (files > 0) return t('cue.filesAway', { arrow, n: files, edge })
  return t('cue.linesAway', { arrow, n: Math.max(1, lines ?? Math.round(px / Math.max(1, lineHeight))) })
}
