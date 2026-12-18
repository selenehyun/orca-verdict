/** The review's own severity scale: the levels its findings use, their order, colour and grouping.
 *  The reviewing agent declares it (`scale`), so any review skill's levels open as written; without one
 *  it is inferred from the findings' severity words. Pure: shared by the editor, panel, cursor and MCP. */

/** Colours stay in Orca's palette: a level picks one of these, never a colour of its own. */
export type Tone = 'critical' | 'caution' | 'minor' | 'info' | 'neutral'
export const TONES: readonly Tone[] = ['critical', 'caution', 'minor', 'info', 'neutral']
/** One level: `rank` orders importance (lower first), `batch` puts it in 한꺼번에 볼 것 (folded, decided in a batch). */
export type Level = { id: string; label: string; rank: number; tone: Tone; batch?: boolean }

/** The inference table: words review skills use, with a sensible rank and tone. Only used when a review
 *  declares no scale (or a finding uses a level it did not declare). */
const KNOWN: [RegExp, Omit<Level, 'id' | 'label'>][] = [
  [/^(blocking|blocker|critical|important|p0|must|error|severe|high)$/, { rank: 0, tone: 'critical' }],
  [/^(warning|warn|major|p1|should|medium|bug)$/, { rank: 1, tone: 'caution' }],
  [/^(minor|p2|could|low|suggestion|consider)$/, { rank: 2, tone: 'minor' }],
  [/^(nit|nitpick|nits|style|trivial|cosmetic|optional)$/, { rank: 3, tone: 'minor', batch: true }],
  [/^(info|note|fyi|question|p3|pre[_-]?existing|praise)$/, { rank: 4, tone: 'info', batch: true }]
]
const known = (id: string) => KNOWN.find(([re]) => re.test(id.trim().toLowerCase()))?.[1]

/** A level for a word nobody declared: the table's, else neutral, ranked after the known ones in order of first use. */
export function inferLevel(id: string, order = 0): Level {
  const k = known(id)
  return k ? { id, label: id, ...k } : { id, label: id, rank: 10 + order, tone: 'neutral' }
}

/** The scale in rank order: the declared levels, plus an inferred one for any severity they lack. */
export function scaleOf(r: { scale?: Level[]; findings: { severity: string }[] }): Level[] {
  const levels = [...(r.scale ?? [])]
  const unknown: string[] = []
  for (const f of r.findings) if (!levels.some((l) => l.id === f.severity) && !unknown.includes(f.severity)) unknown.push(f.severity)
  levels.push(...unknown.map((id, i) => inferLevel(id, i)))
  return levels.sort((a, b) => a.rank - b.rank)
}

const cache = new WeakMap<object, Map<string, Level>>()
/** A finding's level (cached per review object: reviews are immutable values here). */
export function levelOf(r: { scale?: Level[]; findings: { severity: string }[] }, severity: string): Level {
  let m = cache.get(r)
  if (!m) cache.set(r, (m = new Map(scaleOf(r).map((l) => [l.id, l]))))
  return m.get(severity) ?? inferLevel(severity)
}

/** The levels a person must clear first (critical tone): what the header counts as "남음". */
export const mustLevels = (r: { scale?: Level[]; findings: { severity: string }[] }) => scaleOf(r).filter((l) => l.tone === 'critical')
