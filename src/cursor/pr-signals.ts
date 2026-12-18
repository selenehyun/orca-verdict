// PR mode (a GitHub PR with no findings): when the person studies a hunk, sits idle, or only skims.
// Pure, with the clock passed in: editor/cursor/signals.ts runs the timers, the tests run this.
import type { Hunk } from '../format'
import type { Side } from './cue'
import type { CursorEvent } from './screen'

/** Idle thresholds after the review opened (or after the last activity once the person engaged). The
 *  rules pick by level: quiet waits for the second. */
export const IDLE_S = [45, 90] as const
/** Fast-scroll bursts within this window, with no rest or selection between them, are a skim. */
export const SKIM_BURSTS = 3
export const SKIM_WINDOW_MS = 20_000

/** The hunk at the middle of the code view. */
export type HunkInView = { path: string; header: string; index: number }

/** The index of the hunk whose `side` range holds file line `line`, or -1. */
export function hunkAt(hunks: Pick<Hunk, 'header'>[], side: Side, line: number): number {
  return hunks.findIndex(({ header }) => {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(header)
    if (!m) return false
    const [start, len] = side === 'old' ? [+m[1], +(m[2] ?? 1)] : [+m[3], +(m[4] ?? 1)]
    return line >= start && line < start + len
  })
}

export class PrClock {
  private since: number
  private engaged = false
  private idleFired = new Set<number>()
  private bursts: number[] = []
  private hunkFired = new Set<string>()

  constructor(now: number) {
    this.since = now
  }

  /** A key, click or scroll. Before the person engaged it does not count: scrolling around is not reviewing. */
  activity(now: number) {
    if (this.engaged) this.restart(now)
  }

  /** A rest on code, a selection or typing: the person is reading. */
  engage(now: number) {
    this.engaged = true
    this.bursts = []
    this.restart(now)
  }

  private restart(now: number) {
    this.since = now
    this.idleFired.clear()
  }

  /** When the next idle event is due, or null when all fired. */
  nextIdleAt(): number | null {
    const s = IDLE_S.find((x) => !this.idleFired.has(x))
    return s === undefined ? null : this.since + s * 1000
  }

  /** The idle events due by `now`, each threshold once per quiet stretch. */
  idle(now: number): CursorEvent[] {
    const due = IDLE_S.filter((s) => !this.idleFired.has(s) && now - this.since >= s * 1000)
    for (const s of due) this.idleFired.add(s)
    return due.map((seconds) => ({ kind: 'idle', seconds, since: this.engaged ? 'activity' : 'open' }))
  }

  /** A fast-scroll burst started: true when it makes a skim (the count starts over then). */
  burst(now: number): boolean {
    this.bursts = [...this.bursts.filter((t) => now - t < SKIM_WINDOW_MS), now]
    if (this.bursts.length < SKIM_BURSTS) return false
    this.bursts = []
    return true
  }

  /** The hunk-dwell for this hunk and threshold, once each. */
  hunkDwell(h: HunkInView, seconds: number): CursorEvent | null {
    // By header, not index: a pushed commit shifts the indexes, and a changed hunk is a new one.
    const key = `${h.path}|${h.header}|${seconds}`
    if (this.hunkFired.has(key)) return null
    this.hunkFired.add(key)
    return { kind: 'hunk-dwell', path: h.path, hunk: h.index, seconds }
  }
}
