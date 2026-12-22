// Review browsing: when the person studies a hunk, sits idle, or only skims.
// Pure, with the clock passed in: editor/cursor/signals.ts runs the timers, the tests run this.
import type { GithubSource, Hunk, Review } from '../format'
import type { AnchorRef, Side } from './cue'
import type { CursorEvent, Level } from './screen'
import type { StartRow } from '../pr-digest'
import { ledgerKey } from '../cost'
import { textId } from '../pr-digest'

/** Idle thresholds after the review opened (or after the last activity once the person engaged). The
 *  rules pick by level: quiet waits for the second. */
export const IDLE_S = [45, 90] as const
/** Fast-scroll bursts within this window, with no rest or selection between them, are a skim. */
export const SKIM_BURSTS = 3
export const SKIM_WINDOW_MS = 20_000

/** What a cursor answer about a hunk (a summary, a tag, a plan, a remark) belongs to: the head it was read at and the hunk
 *  itself. Never its index, which another commit shifts. */
export const hunkKey = (head: string, path: string, h: Pick<Hunk, 'header' | 'lines'>) => `${path}|${h.header}|${textId(`${head}\n${hunkDiff(h, Infinity)}`)}`
/** Review identity and diff, including local edits made without a new commit. */
export const codeKey = (r: Pick<Review, 'id' | 'title' | 'findings' | 'github' | 'files'>, head: string) =>
  `${ledgerKey(r)}:${r.github?.url ?? ''}@${head}#${textId(r.files.map((f) => [f.path, ...(f.hunks ?? []).map((h) => hunkKey(head, f.path, h))].join('\n')).join('\n'))}`
/** The hunk at the middle of the code view (`key`: hunkKey). */
export type HunkInView = { path: string; index: number; key: string }

/** A studied hunk's lines for the director (`+`/`-`/` ` markers), at most this many. */
export const HUNK_LINES = 80
export const hunkDiff = (h: Pick<Hunk, 'lines'>, max = HUNK_LINES) =>
  h.lines.slice(0, max).map((l) => `${l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' '}${l.text}`).join('\n')

/** Where a remark about the hunk sits: its first run of added lines (at most 3), else of removed ones. */
export function firstChange(path: string, h: Pick<Hunk, 'lines'>): AnchorRef | undefined {
  for (const [type, side, no] of [['add', 'new', 'newNo'], ['del', 'old', 'oldNo']] as const) {
    const i = h.lines.findIndex((l) => l.type === type && l[no])
    if (i < 0) continue
    let end = i
    while (end + 1 < h.lines.length && end - i < 2 && h.lines[end + 1].type === type && h.lines[end + 1][no]) end++
    return { kind: 'lines', path, side, line: h.lines[i][no]!, endLine: h.lines[end][no]! }
  }
  return undefined
}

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

  constructor(now: number, private readonly countActivity = false) {
    this.since = now
  }

  /** A key, click or scroll. Before the person engaged it does not count: scrolling around is not reviewing. */
  activity(now: number) {
    if (this.engaged || this.countActivity) this.restart(now)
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
    const key = `${h.key}|${seconds}`
    if (this.hunkFired.has(key)) return null
    this.hunkFired.add(key)
    return { kind: 'hunk-dwell', path: h.path, hunk: h.index, seconds }
  }
}

// ---------- start-card ----------
// PR mode's start card (design §4): someone opened a PR and is not reviewing (idle since open, or only
// skimming), so one card offers up to three files to start with. Shown once per PR head. Pure: the
// editor (editor/cursor/start-card.ts) draws it, the tests run this.
export const START_ROWS = 3
const REASON_WORDS = 6

/** The once-per-PR storage key: per head, like the GitHub sync cache, so a new push may show it again. */
export const startKey = (gh: Pick<GithubSource, 'url' | 'headSha'>) => `pr-start:${gh.url}@${gh.headSha}`

/** The rows to show: files the PR really has (the order is model output), each once, reasons cut to 6 words. */
export function startRows(order: readonly StartRow[] | undefined, paths: readonly string[]): StartRow[] {
  const seen = new Set<string>()
  const rows: StartRow[] = []
  for (const f of order ?? []) {
    if (rows.length === START_ROWS) break
    if (typeof f?.path !== 'string' || !paths.includes(f.path) || seen.has(f.path)) continue
    seen.add(f.path)
    const words = typeof f.reason === 'string' ? f.reason.trim().split(/\s+/).filter(Boolean) : []
    rows.push({ path: f.path, reason: words.slice(0, REASON_WORDS).join(' ') + (words.length > REASON_WORDS ? '…' : '') })
  }
  return rows
}

/** Reading code: resting on a line, selecting, a dwell on the card, typing. Hunk-dwell is not: a person who
 *  walked away leaves a hunk centered too. */
const reads = (e: CursorEvent) => e.kind === 'select' || e.kind === 'dwell' || (e.kind === 'rest' && /^(old:)?L\d/.test(e.target)) || (e.kind === 'typing' && e.on)

/** When the card shows. `show`: now; `hide`: it is up and the person started (a selection, a file marked
 *  viewed); null: nothing. After either it never shows again for this open (storage covers the next ones). */
export class StartGate {
  private state: 'waiting' | 'shown' | 'done' = 'waiting'
  private read = false
  /** What was seen so far, at any level: the longest idle since the open, and a skim. */
  private idle = 0
  private skimmed = false

  get shown() {
    return this.state === 'shown'
  }

  event(e: CursorEvent, level: Level, finding = false): 'show' | 'hide' | null {
    if ((e.kind === 'select' && !finding) || (this.shown && (e.kind === 'select' || (finding && e.kind === 'decision')))) return this.stop()
    if (finding && e.kind === 'idle' && e.seconds >= (level === 'quiet' ? IDLE_S[1] : IDLE_S[0]) && level !== 'off' && this.state === 'waiting') {
      this.state = 'shown'
      return 'show'
    }
    if (finding) return null
    if (reads(e)) this.read = true
    // `open` only: idle after reading is someone thinking, not someone lost.
    if (e.kind === 'idle' && e.since === 'open') this.idle = Math.max(this.idle, e.seconds)
    else if (e.kind === 'skim') this.skimmed = true
    else return null
    if (this.state !== 'waiting' || !this.due(level) || (e.kind === 'skim' && this.read)) return null
    this.state = 'shown'
    return 'show'
  }

  /** A file was marked viewed: they are reviewing. */
  viewed(): 'hide' | null {
    return this.stop()
  }

  /** Due, but there is no start order for this head (not yet, or the head changed under the card): ready() shows it. */
  wait() {
    if (this.state === 'shown') this.state = 'waiting'
  }

  /** The order came: show now? Not once the person began to read, or with the cursor off. */
  ready(level: Level): boolean {
    if (this.state !== 'waiting' || this.read || !this.due(level)) return false
    this.state = 'shown'
    return true
  }

  /** Picked, dismissed, or already shown for this head (storage): never again this open. */
  close() {
    this.state = 'done'
  }

  /** By the level as it is now, not as it was at the moment itself: quiet waits for the longer stretch. */
  private due(level: Level): boolean {
    return level !== 'off' && (this.idle >= (level === 'quiet' ? IDLE_S[1] : IDLE_S[0]) || (this.skimmed && !this.read))
  }

  private stop(): 'hide' | null {
    const was = this.state
    this.state = 'done'
    return was === 'shown' ? 'hide' : null
  }
}
