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
