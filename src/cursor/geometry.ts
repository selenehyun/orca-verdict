// The cursor's geometry and motion, as plain math: where each form sits for a target rect, the two
// springs, and code-line rects from Monaco's numbers. Pure, so it is tested without a screen.
import { mac, t } from '../i18n'
import type { Form } from './cue'
import type { Planned } from './engine'

export type Rect = { x: number; y: number; w: number; h: number }
/** Everything a form is: one box (position, size, four corner radii, fill alpha) and its opacity. */
export type Shape = { x: number; y: number; w: number; h: number; r1: number; r2: number; r3: number; r4: number; fill: number; op: number }
export const SHAPE_KEYS = ['x', 'y', 'w', 'h', 'r1', 'r2', 'r3', 'r4', 'fill', 'op'] as const

/** Position is stiff (≈220 ms, no overshoot); shape is soft (≈380 ms, ≈6% overshoot): the body
 *  lands first and the shape settles after it, which reads as liquid without a gooey filter. */
export const SPRING = { position: { k: 520, c: 40 }, shape: { k: 320, c: 22 } } as const
export const springOf = (key: (typeof SHAPE_KEYS)[number]) => (key === 'x' || key === 'y' || key === 'op' ? SPRING.position : SPRING.shape)

export type SpringState = { v: number; vel: number; t: number }
/** One frame of semi-implicit Euler (mass 1); dt in seconds. A slow frame is taken in steps of 32 ms at most: one long step
 *  would explode, a shorter one would arrive late. After a second it is at rest anyway. */
export function stepSpring(s: SpringState, p: { k: number; c: number }, dt: number): void {
  for (let left = Math.min(dt, 1); left > 0; left -= 0.032) {
    const h = Math.min(left, 0.032)
    const a = -p.k * (s.v - s.t) - p.c * s.vel
    s.vel += a * h
    s.v += s.vel * h
  }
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
  const right = Math.max(view.x, view.x + view.w - w - EDGE)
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
 *  closest to the code wins; the edge spots only when no row spot fits in the view. When nothing is clear of
 *  everything, it still keeps off its own code if there is room above or below. */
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
  const p = placeClear([...spots.edge, spots.row[0]!], w, h, view, avoid)
  return overlaps({ ...p, w, h }, b.text) ? placeClear(spots.edge, w, h, view, [b.text]) : p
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

/** The shown cue's target moved (scroll, layout): `shift` it along without a new start, or `present`
 *  it again when its form, size or words changed. Neither starts another cue. */
export function followStep(was: { form: Form; rect: Rect; text?: string }, now: { form: Form; rect: Rect; text?: string }): 'shift' | 'present' {
  return now.form !== was.form || now.text !== was.text || Math.abs(now.rect.w - was.rect.w) > 1 || Math.abs(now.rect.h - was.rect.h) > 1 ? 'present' : 'shift'
}

/**
 * A code line range on screen. `box` is the editor's client rect; `startTop`/`endTop` are
 * `getScrolledVisiblePosition` tops (already scrolled) and `lineHeight` its height; the range spans
 * the text area from `contentLeft` to the editor's right edge.
 */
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

// ---------- guide ----------
// A guide's frame: what the cursor shows for a guide cue given where its target is now. Pure, so the
// chain (pinned at the edge with the distance, flipping on overshoot, arriving, speaking) is tested
// without a screen; editor/cursor applies it.
export type GuideFrame = { form: Form; rect: Rect; edge?: 'top' | 'bottom'; text?: string; aside?: string }
export const jumpHint = () => t('cue.jump')

/**
 * `real`: the target's box (null while it is not built). `stand`: what stands for it meanwhile (its
 * file's section), used for direction only, never arrived at. `filesAway`: files between the code in
 * view and the target. `arrived` says the engine should move the guide on to its arrival form.
 */
export function guideFrame(
  cue: Planned,
  real: Rect | null,
  stand: Rect | null,
  view: Rect,
  filesAway = 0,
  /** File lines in view of the target's file and side, when any: the distance in real lines. */
  inView?: { from: number; to: number }
): { frame: GuideFrame | null; arrived: boolean; px: number | null } {
  const rect = real ?? stand
  if (!rect) return { frame: null, arrived: false, px: null }
  const arrived = cue.phase === 'hint' && !!real && reached(real, view)
  if (cue.phase === 'hint' && !arrived) {
    const { edge, px } = towards(rect, view)
    const rows = cue.target.kind === 'lines' ? cue.target.endLine - cue.target.line + 1 : 0
    const t = cue.target
    const lines = t.kind === 'lines' && inView ? (edge === 'top' ? inView.from - t.line : t.line - inView.to) : undefined
    const dist = distanceText(edge, px, real && rows ? real.h / rows : 20, filesAway, lines !== undefined && lines > 0 ? lines : undefined)
    return { frame: { form: 'scroll-hint', rect: view, edge, text: [dist, cue.hint ?? cue.text].filter(Boolean).join(' · '), aside: jumpHint() }, arrived, px }
  }
  if (!real) return { frame: null, arrived, px: null }
  if (cue.phase === 'say') return { frame: { form: 'label', rect: real, text: cue.text }, arrived, px: null }
  return { frame: { form: cue.arrive ?? 'pointer', rect: real }, arrived, px: null }
}

/** The platform's shortcut modifier is down: Cmd on macOS, Ctrl elsewhere. */
export const modKey = (e: { metaKey: boolean; ctrlKey: boolean }) => (mac() ? e.metaKey : e.ctrlKey)
/** A shortcut as this platform names it: ⌘ reads Ctrl+ and ⌥ Alt+ off macOS. */
export const keyLabel = (s: string) => (mac() ? s : s.replace(/⌘/g, 'Ctrl+').replace(/⌥/g, 'Alt+'))
/** Go back, as VSCode has it: ⌃- on macOS, Alt+← elsewhere. `aria`: as `aria-keyshortcuts` writes it. */
export const backKey = (aria = false) => (aria ? (mac() ? 'Control+-' : 'Alt+ArrowLeft') : mac() ? '⌃-' : 'Alt+←')
/** VSCode's: ⌃- and ⌃⇧- on macOS, Alt+← and Alt+→ elsewhere. */
export const historyKey = (e: { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }) =>
  e.metaKey ? undefined
    : mac() ? (e.ctrlKey && !e.altKey && e.code === 'Minus' ? (e.shiftKey ? 'forward' : 'back') : undefined)
      : e.altKey && !e.ctrlKey && !e.shiftKey ? (e.key === 'ArrowLeft' ? 'back' : e.key === 'ArrowRight' ? 'forward' : undefined) : undefined
/** `aria-keyshortcuts` for the modifier with Enter. */
export const modEnter = () => (mac() ? 'Meta+Enter' : 'Control+Enter')
/** While a popover, menu or dialog is open, keys are for it, never for the review behind, wherever the focus is (a redraw can
 *  drop it on the page). Ours are there only while open; Monaco keeps its closed find box in the page, so only a key in it counts. */
export const inPopup = (e: KeyboardEvent) => {
  const at = e.target as Element | null
  if (at?.closest?.('[role="dialog"], [role="menu"], .peekview-widget')) return true
  // A text field outside it (reached with Tab) keeps its own keys: typing, Enter, ⌘↵ (Esc still closes the popover).
  if (e.key !== 'Escape' && at?.matches?.('textarea, input') && !at.classList.contains('inputarea')) return false
  return !!document.querySelector(':is([role="dialog"], [role="menu"]):not([hidden], .monaco-editor *)')
}

/** The key that jumps to a guide's target: a bare Enter (not composing text). */
export const isJumpKey = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; isComposing?: boolean }) =>
  e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.isComposing

// ---------- palette ----------
// The agent cursor's colour choices (the cursorColor setting). Each is one hue in three tones: `fill`
// (the drop, labels, captions, the highlighter's tint), `ink` (words on the fill) and `deep` (rings and
// the name tag on a light theme). Pure, so the contrast promise is tested: ink on fill and deep on white
// at least 4.5:1, fill on Orca's dark background at least 4.5:1.
export const COLORS = ['purple', 'blue', 'teal', 'green', 'amber', 'orange', 'pink', 'accent'] as const
export type CursorColor = (typeof COLORS)[number]
export type Palette = { fill: string; ink: string; deep: string }

export const PALETTES: Record<Exclude<CursorColor, 'accent'>, Palette> = {
  purple: { fill: '#a78bfa', ink: '#1b1433', deep: '#6d28d9' },
  blue: { fill: '#60a5fa', ink: '#0b1b33', deep: '#1d4ed8' },
  teal: { fill: '#2dd4bf', ink: '#062925', deep: '#0f766e' },
  green: { fill: '#4ade80', ink: '#052e16', deep: '#15803d' },
  amber: { fill: '#fbbf24', ink: '#2b1b02', deep: '#b45309' },
  orange: { fill: '#fb923c', ink: '#2d1204', deep: '#c2410c' },
  pink: { fill: '#f472b6', ink: '#33091f', deep: '#be185d' }
}
export const asColor = (v: unknown): CursorColor => (COLORS as readonly unknown[]).includes(v) ? (v as CursorColor) : 'purple'

type RGB = [number, number, number]
/** `#rgb`, `#rrggbb` or `rgb(r, g, b)` (what a CSS variable holds), or null. */
export function parseColor(s: string): RGB | null {
  const t = s.trim()
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t)?.[1]
  if (h) {
    const x = h.length === 3 ? [...h].map((c) => c + c).join('') : h
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as RGB
  }
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(t)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}
const hex = (c: RGB) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
const luminance = ([r, g, b]: RGB) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
/** WCAG contrast ratio of two colours. */
export function contrast(a: string, b: string): number {
  const x = luminance(parseColor(a)!)
  const y = luminance(parseColor(b)!)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const mix = (c: RGB, to: RGB, k: number): RGB => c.map((v, i) => v + (to[i] - v) * k) as RGB

/** The theme's accent made into a palette: lightened until it reads on the dark background, ink black or
 *  white (whichever reads better on it), deep darkened until it reads on white. Null when unreadable input. */
export function accentPalette(accent: string): Palette | null {
  const c = parseColor(accent)
  if (!c) return null
  let fill = c
  for (let k = 0.1; contrast(hex(fill), '#1e1e1e') < 4.5 && k <= 1; k += 0.1) fill = mix(c, [255, 255, 255], k)
  let deep = c
  for (let k = 0.1; contrast(hex(deep), '#ffffff') < 4.5 && k <= 1; k += 0.1) deep = mix(c, [0, 0, 0], k)
  const ink = contrast(hex(fill), '#111111') >= contrast(hex(fill), '#ffffff') ? '#111111' : '#ffffff'
  return { fill: hex(fill), ink, deep: hex(deep) }
}

/** The palette for a setting value; `accent` falls back to purple when the host gives no accent. */
export const paletteOf = (color: CursorColor, accent?: string): Palette => (color === 'accent' ? (accent && accentPalette(accent)) || PALETTES.purple : PALETTES[color])
/** CSS custom properties (`r, g, b` triples, as rgb()/rgba() take them). */
export function paletteVars(p: Palette): Record<string, string> {
  const t = (s: string) => parseColor(s)!.join(', ')
  return { '--agent': t(p.fill), '--agent-ink': t(p.ink), '--agent-deep': t(p.deep) }
}
