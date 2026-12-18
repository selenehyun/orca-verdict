// PR mode's start card (design §4): someone opened a PR and is not reviewing (idle since open, or only
// skimming), so one card offers up to three files to start with. Shown once per PR head. Pure: the
// editor (editor/cursor/start-card.ts) draws it, the tests run this.
import type { GithubSource } from '../format'
import type { CursorEvent, Level } from './screen'
import { IDLE_S } from './pr-signals'

/** One row of the start order: a file and why to read it there (≤6 words, from the digest). */
export type StartFile = { path: string; reason: string }
/** The files to start with, best first. The PR prompt's warm-up turn computes it at PR open. */
export type StartOrder = StartFile[]

export const START_ROWS = 3
const REASON_WORDS = 6

/** The once-per-PR storage key: per head, like the GitHub sync cache, so a new push may show it again. */
export const startKey = (gh: Pick<GithubSource, 'url' | 'headSha'>) => `pr-start:${gh.url}@${gh.headSha}`

/** The rows to show: files the PR really has (the order is model output), each once, reasons cut to 6 words. */
export function startRows(order: StartOrder | undefined, paths: readonly string[]): StartOrder {
  const seen = new Set<string>()
  const rows: StartOrder = []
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

  get shown() {
    return this.state === 'shown'
  }

  event(e: CursorEvent, level: Level): 'show' | 'hide' | null {
    if (e.kind === 'select') return this.stop()
    if (reads(e)) this.read = true
    if (this.state !== 'waiting' || level === 'off') return null
    // Quiet waits for the longer stretch. `open` only: idle after reading is someone thinking, not someone lost.
    const idle = e.kind === 'idle' && e.since === 'open' && e.seconds === (level === 'quiet' ? IDLE_S[1] : IDLE_S[0])
    if (!idle && !(e.kind === 'skim' && !this.read)) return null
    this.state = 'shown'
    return 'show'
  }

  /** A file was marked viewed: they are reviewing. */
  viewed(): 'hide' | null {
    return this.stop()
  }

  /** Picked, dismissed, or already shown for this head (storage): never again this open. */
  close() {
    this.state = 'done'
  }

  private stop(): 'hide' | null {
    const was = this.state
    this.state = 'done'
    return was === 'shown' ? 'hide' : null
  }
}
