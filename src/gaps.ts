/** The lines a diff skips between its hunks, told from the hunks alone, and the file with some of them opened. Pure: editor/gaps.ts reads the
 *  text when the person asks for it. */
import type { Hunk, ReviewFile } from './format'
import { codeOf, type Key, paramsOf, t } from './i18n'

/** So many lines a step opens; a gap no longer than this opens at once. */
export const STEP = 20
/** The first line skipped on each side, and how many. */
export type Gap = { old: number; new: number; size: number }
/** How many lines of a gap are open: under the hunk above it, and over the hunk below. */
export type GapEdge = 'top' | 'bottom'
export type PullWay = -1 | 1
export type Opened = { top: number; bottom: number; ways?: Partial<Record<GapEdge, PullWay>>; /** An edge of its row is being dragged: the row stays between the two parts, all open or not. */ held?: true }
export const outward = (edge: GapEdge): PullWay => edge === 'top' ? -1 : 1

/** An unset direction becomes fixed with the first movement past the click threshold. */
export function pullWay(open: Opened, edge: GapEdge, by: number, active?: PullWay): PullWay | undefined {
  if (active) return active
  if (open[edge]) return open.ways?.[edge] ?? outward(edge)
  if (Math.abs(by) > 2) return by < 0 ? -1 : 1
}

export function openedEdge(open: Opened, edge: GapEdge, count: number, way = open.ways?.[edge]): Opened {
  const ways = { ...open.ways }
  if (count && way) ways[edge] = way
  else delete ways[edge]
  return { top: open.top, bottom: open.bottom, [edge]: count, ...(ways.top || ways.bottom ? { ways } : {}) }
}

export const allOpen = ({ size }: Gap, { top, bottom, held }: Opened) => !held && top + bottom >= size

/** Where a hunk starts on one side and where the code goes on after it. A side without lines there has only its header, which then names the line before. */
function span({ header, lines }: Hunk, side: 'oldNo' | 'newNo'): [number, number] {
  const own = lines.filter((l) => l[side] !== undefined)
  if (own.length) return [own[0][side]!, own.at(-1)![side]! + 1]
  const after = Number(/^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(header)?.[side === 'oldNo' ? 1 : 2]) + 1
  return [after, after]
}

/** The gap before each hunk. Nothing where no line is skipped, or where the two sides don't skip as many: then the hunks don't fit together. */
export function gapsOf(hunks: Hunk[]): (Gap | undefined)[] {
  let [old, now] = [1, 1]
  return hunks.map((hunk) => {
    const [was, is] = [span(hunk, 'oldNo'), span(hunk, 'newNo')]
    const gap = { old, new: now, size: was[0] - old }
    ;[old, now] = [was[1], is[1]]
    return gap.size > 0 && gap.size === is[0] - gap.new ? gap : undefined
  })
}

const bare = (line?: string) => line?.replace(/\r$/, '')
/** Whether the hunks were made from this text, as far as they show that side of it. */
export const fits = (text: string[], hunks: Hunk[], side: 'oldNo' | 'newNo') =>
  hunks.every((hunk) => hunk.lines.every((l) => l[side] === undefined || bare(text[l[side] - 1]) === bare(l.text)))

/** The file with the opened lines as context of the hunks beside them. `row`: what the row of a gap says in place of its header, if anything.
 *  A gap that is all open has its lines under its row. `text`: one side of the file, whose skipped lines are those of the other side too. */
export function openGaps(file: ReviewFile, text: string[], side: 'old' | 'new', opened: ReadonlyMap<number, Opened>, row: (k: number, gap: Gap) => string | undefined): ReviewFile {
  const gaps = gapsOf(file.hunks!)
  const cut = (gap: Gap, from: number, to: number): Hunk['lines'] =>
    Array.from({ length: to - from }, (_, i) => ({ type: 'ctx', oldNo: gap.old + from + i, newNo: gap.new + from + i, text: text[gap[side] + from + i - 1] ?? '' }))
  const parts = gaps.map((gap, k) => {
    const open = opened.get(k) ?? { top: 0, bottom: 0 }
    const { top, bottom } = open
    if (!gap) return { above: [], below: [] }
    return allOpen(gap, open) ? { above: [], below: cut(gap, 0, gap.size) } : { above: cut(gap, 0, top), below: cut(gap, gap.size - bottom, gap.size) }
  })
  return { ...file, hunks: file.hunks!.map((hunk, k) => ({
    ...hunk,
    header: (gaps[k] && row(k, gaps[k])) ?? hunk.header,
    lines: [...parts[k].below, ...hunk.lines, ...(parts[k + 1]?.above ?? [])]
  })) }
}

/** Reasons that already say what to do about them. */
const COMPLETE: Key[] = ['gap.other', 'error.host.timeout', 'error.host.consent', 'gh.err.noGh', 'gh.err.auth', 'gh.err.sso', 'gh.err.rateLimited']
/** Reasons that need other words here: what they say is of a file by its name, or of something that was sent. */
const OTHER: Partial<Record<Key, Key>> = { 'git.noPath': 'gap.other', 'git.notFile': 'gap.other', 'error.noSource': 'gap.noText', 'gh.err.notFound': 'gap.noAccess', 'gh.err.forbidden': 'gap.noAccess', 'gh.err.account': 'gap.noAccess' }

/** Why a file could not be read and one thing to do, for its row: never the words of git or gh, which the tooltip has. */
export function plainReason(error: string): string {
  const code = codeOf(error)
  if (!code && /maxBuffer/.test(error)) return t('gap.large')
  // What git says of a commit it does not have. Where it speaks another language than English, the row says the last line instead.
  if (!code && /not a valid (?:commit|object) name|invalid object name|(?:exists on disk, but not|does not exist) in/i.test(error)) return t('gap.noCommit')
  if (code && OTHER[code]) return t(OTHER[code])
  const said = code ? t(code, { ...paramsOf(error), detail: '' }) : t('history.fileFailed', { error: '' })
  return code && COMPLETE.includes(code) ? said : t('gap.retry', { error: said.replace(/[\s:：.。]+$/, '') })
}
