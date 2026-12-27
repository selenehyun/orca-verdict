// The cue queue and scheduler: which cue the cursor shows now. Pure (the clock is injected), so the
// timing rules are tested without a screen.
//
// - Higher priority interrupts lower; equal priority waits its turn (FIFO). An interrupted tutorial or
//   walkthrough label is paused, not ended: it comes back for what was left of its time once the
//   interruption is over. A passing move of theirs (pointer, highlight, spotlight) already played its
//   entrance: it ends instead of replaying from the start. The answer to a selection is not ended by
//   the click that may start the next selection: the next answer replaces it in place.
// - The quietness level sets how often the cursor may step in (POLICY); the tutorial and the
//   walkthrough the person asked for are exempt, and so are idle and scroll-hint (they point at
//   where the work is, not at what to think).
// - A label's text is never said twice for the same target in a session.
// - Typing hides the cursor and drops what was waiting; the person's input outranks every cue.
// - A screen change makes older cues stale. Rule cues fill the gap at once; the director's plan for
//   the same screen replaces them in place (same slot, so no second rate-limit charge).
// - A guide (a scroll-hint whose target is the place itself, not a viewport edge) is one chain:
//   `hint` while the target is off screen (no time limit, scrolling never ends it) → `arrive` (the
//   intended form on the target, ARRIVE_MS or until the person acts) → `say` (its text as a label).
//   It ends early only when the person moves on: another screen, Esc, or scrolling away for AWAY_MS.
// - One cue at a time, deliberately (the cursor must not hop): a cue that started stays at least
//   MIN_HOLD_MS (a label: long enough to read) unless the person acts or its target leaves the screen;
//   offers within COALESCE_MS are decided once; automatic cues start at most one per moveGapMs (the
//   first one after the person brought a new screen: RESPONSE_GAP_MS). The director's plan replaces a
//   rule cue only when it differs (target or form); otherwise the cue stays and takes its words. A plan
//   asked before the person's last action is dropped.
// - PR mode: a remark on a hunk (`kind`) is said once per hunk and kind, at most one per PR_GAP_MS
//   unless the person asked (a selection). Esc on one twice in a row doubles that gap; the third time
//   the level drops to quiet for this review (dismiss()).
import { anchorKey, DEFAULT_MS, isBox, isGuide, PRIORITY, type Cue, type Feature } from './cue'
import { DEFAULT_LEVEL, type Level } from './screen'

export type Source = 'rule' | 'director' | 'tutorial' | 'walk'
export type Phase = 'hint' | 'arrive' | 'say'
export type Planned = Cue & { source: Source; screen: number; batch: number; /** Guides only: where the chain is. */ phase?: Phase }
export type EndReason = 'done' | 'until' | 'input' | 'preempted' | 'replaced' | 'stale' | 'cancelled' | 'typing' | 'off' | 'dismissed' | /** Scrolled away from a guide's target. */ 'away'
export type Ended = { cue: Planned; reason: EndReason }
export type DropReason = 'stale' | 'off' | 'typing' | 'repeat' | 'rate' | 'replaced' | 'cancelled' | 'input'
export type UserKind = 'click' | 'key' | 'scroll' | 'decision'

type Policy = { speakGapMs: number; moveGapMs: number }
/** Per level: two cues that speak (labels) at least `speakGapMs` apart (a label over budget is
 *  dropped), and any two automatic cues at least `moveGapMs` apart (the later one waits). Members of
 *  one plan after its first ride along. */
export const POLICY: Record<Exclude<Level, 'off'>, Policy> = {
  quiet: { speakGapMs: 45_000, moveGapMs: 4000 },
  normal: { speakGapMs: 15_000, moveGapMs: 1500 },
  active: { speakGapMs: 6000, moveGapMs: 1000 }
}
/** PR mode: two unprompted remarks on hunks at least this far apart, per level. */
export const PR_GAP_MS: Record<Exclude<Level, 'off'>, number> = { quiet: 45_000, normal: 20_000, active: 10_000 }
/** Esc on a PR remark this many times in a row doubles PR_GAP_MS; QUIET_AFTER times drops to quiet. */
export const BACKOFF_AFTER = 2
export const QUIET_AFTER = 3
/** What a cue said, for "never twice": a PR remark by hunk and kind, other words by target and text. */
const saidKey = (c: Pick<Cue, 'target' | 'text' | 'kind' | 'hunk'>) => (c.kind && c.hunk ? `${c.hunk}|${c.kind}` : `${anchorKey(c.target)}|${c.text}`)
/** A PR remark with a detail stays at least this long (it may still be preempted): time to read it and press Tab. */
export const DETAIL_MS = 7000
/** A cue that started stays at least this long (unless the person acts or its target goes). */
export const MIN_HOLD_MS = 1200
/** The first cue after the person brought a new screen may follow the last one this soon. */
export const RESPONSE_GAP_MS = 600
/** Offers and screen changes this close together are decided once, after the burst. */
export const COALESCE_MS = 300
/** How long a label must stay to be read: 250 ms plus 60 ms a character, at most READ_CAP_MS. */
export const READ_CAP_MS = 4000
export const readMs = (text = '') => Math.min(READ_CAP_MS, 250 + 60 * [...text].length)
/** A label, or a box with its caption: words the person reads (holds, budget, no repeats). */
const speaks = (c: Cue) => c.form === 'label' || (isBox(c.form) && !!c.text)
const holdFor = (c: Cue) => Math.max(MIN_HOLD_MS, speaks(c) ? readMs(c.text) : 0)
/** A guide's arrival form holds this long (unless the person acts first), then its label speaks. */
export const ARRIVE_MS = 1500
export const SAY_MS = 4000
/** Scrolling this much farther from the target than the closest it got, for AWAY_MS, ends a guide. */
export const AWAY_PX = 400
export const AWAY_MS = 3000
/** The person's move to a new screen (J/K, a row, a decision) is followed by the app's own work for it:
 *  the same key or click reaching the cursor late, the smooth scroll to the card, layout. For this long
 *  the cues of that screen are its answer, not something those follow-ups end. */
export const NAV_MS = 1000

const manual = (c: Planned) => c.source === 'tutorial' || c.source === 'walk'
/** The same thing on screen: one form on the same target (lines that overlap). A guide is the same as
 *  the form it lands as. */
function sameCue(a: Cue, b: Cue): boolean {
  const lands = (g: Cue, f: Cue) => g.form === 'scroll-hint' && g.arrive === f.form
  if (a.form !== b.form && !lands(a, b) && !lands(b, a)) return false
  const x = a.target
  const y = b.target
  if (x.kind === 'lines' && y.kind === 'lines') return x.path === y.path && x.side === y.side && x.line <= (y.endLine ?? y.line) && y.line <= (x.endLine ?? x.line)
  return anchorKey(x) === anchorKey(y)
}
const exempt = (c: Planned) => manual(c) || c.form === 'idle' || c.form === 'scroll-hint'

export class CueEngine {
  level: Level
  private off: ReadonlySet<Feature> = new Set()
  screen = 0
  private typingNow = false
  private queue: Planned[] = []
  private active: { cue: Planned; start: number; end: number | null; holdUntil: number; replaced?: boolean } | null = null
  private ended: Ended[] = []
  private said = new Set<string>()
  /** A paused tutorial or walkthrough label and the time it had left (null: it waits on its `until`). */
  private paused = new WeakMap<Planned, number | null>()
  private lastSpeak = -Infinity
  /** PR remarks: when the last one started, Esc on them in a row, whether the level was dropped for it. */
  private lastRemark = -Infinity
  private dismissals = 0
  private quieted = false
  private lastStart = -Infinity
  /** The batch admitted last (its later members skip the gap), and the screen whose rule cue was
   *  admitted (the director's plan for that screen takes its slot). */
  private liveBatch = -1
  private ruleSlot = -1
  private batches = 0
  /** Burst coalescing, the screen whose first cue started, and the person's last click, key or decision. */
  private settleUntil = -Infinity
  private screenAt = -Infinity
  private startedScreen = -1
  private settledScreen = -1
  private lastAct = -Infinity
  /** The playing guide's closest distance to its target, and since when it has been well past that. */
  private best = Infinity
  private awaySince: number | null = null

  constructor(
    private now: () => number,
    level: Level = DEFAULT_LEVEL,
    private onDrop: (cue: Planned, reason: DropReason) => void = () => {}
  ) {
    this.level = level
  }

  get typing() {
    return this.typingNow
  }
  current(): Planned | null {
    return this.active?.cue ?? null
  }
  has(source: Source): boolean {
    return this.active?.cue.source === source || this.queue.some((c) => c.source === source)
  }
  /** Whether a new cue could step in now: the director is not asked when nothing could show. */
  budget(t = this.now()): { speak: boolean; move: boolean } {
    if (this.level === 'off' || this.typingNow) return { speak: false, move: false }
    const p = POLICY[this.level]
    return { speak: t - this.lastSpeak >= p.speakGapMs, move: t - this.lastStart >= p.moveGapMs }
  }

  setLevel(level: Level) {
    this.level = level
    if (level === 'off') this.drop((c) => !manual(c), 'off')
  }

  /** The features the person turned off: their cues go now, and none starts. */
  setOff(off: ReadonlySet<Feature>) {
    this.off = off
    this.drop((c) => !!c.feature && off.has(c.feature), 'off')
  }

  resetReview() {
    this.changeScreen()
    this.cancel('rule')
    this.cancel('director')
    this.lastRemark = -Infinity
    this.dismissals = 0
    this.quieted = false
    this.said.clear()
  }

  /** The screen changed (another finding, a decision, a walkthrough step): older cues are stale.
   *  `settled`: the event waited for itself (a selection settles over SETTLE_MS), so its answer is not
   *  coalesced again and can show at once. */
  changeScreen(settled = false): number {
    this.screen++
    this.screenAt = this.now()
    if (!settled) this.settleUntil = this.now() + COALESCE_MS
    this.settledScreen = settled ? this.screen : -1
    this.drop((c) => !manual(c) && c.screen < this.screen, 'stale')
    return this.screen
  }

  /** Queues one plan, played in order. Cues for an older screen are dropped, and so is a plan asked
   *  (`askedAt`) before the person's last click, key or decision: they moved on. */
  offer(cues: Cue[], source: Source, screen = this.screen, askedAt?: number, append = false): number {
    const batch = ++this.batches
    const t = this.now()
    if ((screen !== this.screen && source !== 'tutorial') || (askedAt !== undefined && askedAt < this.lastAct)) {
      for (const c of cues) this.onDrop({ ...c, source, screen, batch }, 'stale')
      return 0
    }
    // Words already said on that target are dropped now, not when their turn comes: the cursor must
    // not stay put waiting for a cue that will never start.
    let planned = cues
      .map((c): Planned => ({ ...c, source, screen, batch }))
      .filter((c) => {
        if (c.feature && this.off.has(c.feature)) return this.onDrop(c, 'off'), false
        // The playing rule remark on this hunk (the warm-up's summary) may still take the director's words for it.
        const a = this.active?.cue
        const takes = source === 'director' && !!c.kind && a?.source === 'rule' && a.screen === screen && a.kind === c.kind && a.hunk === c.hunk
        const said = speaks(c) && !manual(c) && !takes && this.said.has(saidKey(c))
        if (said) this.onDrop(c, 'repeat')
        return !said
      })
    // `append`: the director adds to the instant answer (a selection's meaning after its uses) instead of replacing it.
    if (source === 'director' && !append) {
      // Replace the instant rule cues for this screen: queued ones go; a playing one stays if the plan
      // opens with the same thing (it takes the plan's words), else it hands over after its hold.
      this.queue = this.queue.filter((c) => {
        if (c.source !== 'rule' || c.screen !== screen) return true
        this.onDrop(c, 'replaced')
        return false
      })
      const a = this.active
      if (a && a.cue.source === 'rule' && a.cue.screen === screen && planned.length) {
        const first = planned[0]
        if (sameCue(a.cue, first)) {
          if (first.text && first.text !== a.cue.text) {
            a.cue.text = first.text
            if (speaks(a.cue) || a.cue.phase === 'say') {
              this.said.add(saidKey({ target: a.cue.target, text: first.text, kind: first.kind, hunk: first.hunk }))
              a.holdUntil = Math.max(a.holdUntil, t + readMs(first.text))
              if (a.end !== null) a.end = Math.max(a.end, a.holdUntil)
            }
          }
          // A PR remark keeps what it is (Tab, Esc and once-per-hunk go by it).
          if (first.kind) Object.assign(a.cue, { kind: first.kind, hunk: first.hunk, detail: first.detail })
          if (first.detail && a.end !== null) a.end = Math.max(a.end, a.start + DETAIL_MS)
          this.onDrop(first, 'replaced')
          planned = planned.slice(1)
          this.liveBatch = batch // the rest of the plan follows as this cue's own
        } else if (!this.refuse(first, t)) {
          // Only for a plan that can start: a refused one would leave the screen without either.
          a.end = Math.min(a.end ?? Infinity, Math.max(t, a.holdUntil))
          a.replaced = true
        }
      }
    }
    if (planned.some((c) => !manual(c)) && screen !== this.settledScreen) this.settleUntil = Math.max(this.settleUntil, t + COALESCE_MS)
    this.queue.push(...planned)
    return batch
  }

  /** Typing hides the cursor and drops what waits (the tutorial only pauses). */
  setTyping(on: boolean) {
    this.typingNow = on
    if (on) this.drop((c) => !manual(c), 'typing')
  }

  /** Something the person did: it ends cues waiting for it, and a click or key ends any hint. */
  user(kind: UserKind) {
    const a = this.active?.cue
    const acted = kind === 'click' || kind === 'key' || kind === 'decision'
    if (acted) this.lastAct = this.now()
    if (a?.phase) {
      // A guide ignores scrolling and input while it leads; on arrival, acting skips to its words.
      if (a.phase === 'arrive' && acted) this.say(this.now())
      else if (a.phase === 'say' && acted) this.finish('input')
    } else if (a) {
      const u = a.until
      const match =
        (u === 'click' && kind === 'click') ||
        (u === 'key' && kind === 'key') ||
        (u === 'input' && (kind === 'click' || kind === 'key')) ||
        (u === 'scroll' && kind === 'scroll') ||
        (u === 'decision' && kind === 'decision')
      if (match) this.finish('until')
      else if (!manual(a) && acted && a.form !== 'idle' && a.form !== 'scroll-hint' && !(kind === 'click' && a.priority >= PRIORITY.answer)) this.finish('input')
    }
    if (kind === 'decision') this.drop((c) => c.source === 'tutorial' && c.until === 'decision', 'input')
    // An act drops what waited from before it, not the answer to the screen it just brought.
    if (acted) this.drop((c) => !manual(c) && c !== this.active?.cue && !this.fresh(c), 'input')
  }

  /** A cue of the screen the person brought within NAV_MS. */
  private fresh(c: Planned): boolean {
    return c.screen === this.screen && this.now() - this.screenAt < NAV_MS
  }

  /** Ends every cue of a source (the tutorial skipped with Esc, the walkthrough closed). A fast
   *  scroll passes `keepGuides`: a guide is what helps the person scrolling, and the cues of a screen
   *  just brought stay (that scroll is the app taking the person there). */
  cancel(source: Source, keepGuides = false) {
    this.drop((c) => c.source === source && !(keepGuides && (isGuide(c) || this.fresh(c))), 'cancelled')
  }

  /** The playing guide's target came on screen: show the intended form there. */
  arrive() {
    const a = this.active
    if (!a || a.cue.phase !== 'hint') return
    a.cue.phase = 'arrive'
    a.end = this.now() + ARRIVE_MS
    a.holdUntil = this.now() + MIN_HOLD_MS
    this.awaySince = null
  }

  /** The playing cue's target is off screen: it becomes a guide to it (pointer, ring or highlight on
   *  arrival; a label arrives as a pointer and then speaks). */
  toGuide() {
    const a = this.active
    if (!a || isGuide(a.cue) || a.cue.target.kind === 'viewport' || a.cue.form === 'idle' || a.cue.form === 'scroll-hint') return
    const f = a.cue.form
    a.cue = { ...a.cue, form: 'scroll-hint', arrive: f === 'highlight' || f === 'ring' ? f : f === 'spotlight' ? 'ring' : 'pointer', phase: 'hint' }
    if (f !== 'label') delete a.cue.text
    a.end = null
    this.best = Infinity
    this.awaySince = null
  }

  /** How far (px) the playing guide's target is from the viewport now. */
  distance(px: number) {
    const a = this.active
    if (!a || a.cue.phase !== 'hint') return
    const t = this.now()
    if (px < this.best) {
      this.best = px
      this.awaySince = null
    } else if (px > this.best + AWAY_PX) this.awaySince ??= t
    else this.awaySince = null
  }

  /** Esc on the playing PR remark: it ends, and the person's "not now" counts toward the back-off.
   *  'quiet' the first time the level drops for it (show the one-time notice); null when the playing
   *  cue is not a remark (Esc means something else). */
  dismiss(): 'backoff' | 'quiet' | null {
    if (!this.active?.cue.kind) return null
    this.finish('dismissed')
    this.dismissals++
    if (this.dismissals < QUIET_AFTER || this.quieted) return 'backoff'
    this.quieted = true
    if (this.level !== 'off') this.setLevel('quiet')
    return 'quiet'
  }

  /** Tab on the playing PR remark: its detail opens and it stays until the person acts. The person
   *  engaged, so the run of dismissals is broken. False when there is no detail to open. */
  expand(): boolean {
    const a = this.active
    if (!a?.cue.detail || a.cue.phase) return false
    a.end = null
    this.dismissals = 0
    return true
  }

  /** The person did what the playing guide step waits for: on to the next. */
  pass() {
    this.finish('done')
  }

  /** Ends the playing cue (its target is not on screen). */
  cancelActive() {
    this.finish('cancelled')
  }

  /** Advances time: ends what ran out, lets a higher cue interrupt, starts the next. */
  update(): { cue: Planned | null; hidden: boolean; ended: Ended[] } {
    const t = this.now()
    if (this.active?.cue.phase === 'hint' && this.awaySince !== null && t - this.awaySince >= AWAY_MS) this.finish('away')
    if (this.active && this.active.end !== null && t >= this.active.end) {
      if (this.active.cue.phase === 'arrive') this.say(t)
      else this.finish(this.active.replaced ? 'replaced' : 'done')
    }
    for (;;) {
      const i = this.next()
      if (i < 0) break
      const top = this.queue[i]
      if (t < this.readyAt(top)) break
      if (this.active) {
        if (top.priority <= this.active.cue.priority) break
        if (!manual(top) && t < this.active.holdUntil) break
      }
      this.queue.splice(i, 1)
      // Refused before it ends anything: a cue that will not show must not take the playing one away.
      const why = this.refuse(top, t)
      if (why) {
        this.onDrop(top, why)
        continue
      }
      if (this.active) {
        // The person's tutorial or walkthrough label pauses (back at the front of its turn) with the time it had left.
        const a = this.active
        if (manual(a.cue) && !a.cue.phase && (a.cue.form === 'label' || (a.cue.until && a.cue.until !== 'time'))) {
          this.paused.set(a.cue, a.end === null ? null : Math.max(MIN_HOLD_MS, a.end - t))
          this.queue.unshift(a.cue)
          this.active = null
        } else this.finish('preempted')
      }
      this.start(top, t)
    }
    const ended = this.ended
    this.ended = []
    const cue = this.active?.cue ?? null
    return { cue, hidden: (this.typingNow && !(cue && cue.source === 'tutorial')) || (this.level === 'off' && !(cue && manual(cue))), ended }
  }

  /** When update() should run next, or null when nothing is timed. */
  nextWakeAt(): number | null {
    const times: number[] = []
    const a = this.active
    if (a?.end != null) times.push(a.end)
    if (a?.cue.phase === 'hint' && this.awaySince !== null) times.push(this.awaySince + AWAY_MS)
    const i = this.next()
    if (i >= 0) {
      const top = this.queue[i]
      if (!a) times.push(Math.max(this.now(), this.readyAt(top)))
      else if (top.priority > a.cue.priority) times.push(Math.max(this.now(), this.readyAt(top), manual(top) ? 0 : a.holdUntil))
    }
    return times.length ? Math.min(...times) : null
  }

  /** Whether a cue is waiting to start (the cursor stays where it is meanwhile, not home and back). */
  get waiting(): boolean {
    return this.queue.length > 0
  }

  /** When a queued cue may start: after a burst settles and one gap after the last automatic cue. The
   *  person's own tutorial and walkthrough, and later members of the playing plan, do not wait. */
  private readyAt(c: Planned): number {
    if (manual(c) || c.batch === this.liveBatch) return -Infinity
    const gap = c.screen !== this.startedScreen ? RESPONSE_GAP_MS : this.level === 'off' ? 0 : POLICY[this.level].moveGapMs
    const rides = c.source === 'director' && this.ruleSlot === c.screen
    return Math.max(this.settleUntil, rides ? -Infinity : this.lastStart + gap)
  }

  private next(): number {
    let best = -1
    for (let i = 0; i < this.queue.length; i++) if (best < 0 || this.queue[i].priority > this.queue[best].priority) best = i
    return best
  }

  private refuse(c: Planned, t: number): DropReason | null {
    if (this.level === 'off' && !manual(c)) return 'off'
    if (this.typingNow && !manual(c)) return 'typing'
    if (c.screen < this.screen && !manual(c)) return 'stale'
    if (speaks(c) && !manual(c) && this.said.has(saidKey(c))) return 'repeat'
    if (exempt(c) || this.level === 'off') return null
    if (c.kind && c.priority < PRIORITY.answer && t - this.lastRemark < PR_GAP_MS[this.level] * (this.dismissals >= BACKOFF_AFTER ? 2 : 1)) return 'rate'
    const rides = c.batch === this.liveBatch || (c.source === 'director' && this.ruleSlot === c.screen)
    if (rides) return null
    // An answer to what the person just selected was asked for: the speak budget is for unprompted words.
    // The speak budget is for labels: a box's caption belongs to the mark, which moves on the move budget.
    if (c.form === 'label' && c.screen !== this.settledScreen && t - this.lastSpeak < POLICY[this.level].speakGapMs) return 'rate'
    return null
  }

  private start(c: Planned, t: number) {
    const ms = isGuide(c) ? 0 : (c.durationMs ?? (c.until && c.until !== 'time' ? 0 : DEFAULT_MS[c.form]))
    if (isGuide(c)) {
      c.phase = 'hint'
      this.best = Infinity
      this.awaySince = null
    }
    // The tutorial and walkthrough keep their own pace (the person steps them); automatic cues stay readable.
    const hold = manual(c) ? 0 : holdFor(c)
    const left = this.paused.get(c)
    this.paused.delete(c)
    this.active = { cue: c, start: t, end: left !== undefined ? (left === null ? null : t + left) : ms > 0 ? t + Math.max(ms, hold, c.detail ? DETAIL_MS : 0) : null, holdUntil: t + hold }
    if (!manual(c)) {
      this.lastStart = t
      this.startedScreen = c.screen
    }
    if (!exempt(c) && c.form === 'label') this.lastSpeak = t
    if (speaks(c)) this.said.add(saidKey(c))
    if (c.kind && c.priority < PRIORITY.answer && !exempt(c)) this.lastRemark = t
    // A director plan that took this screen's slot does not open a new one.
    if (c.batch !== this.liveBatch && c.source === 'rule') this.ruleSlot = c.screen
    this.liveBatch = c.batch
  }

  /** A guide after its arrival: its text as a label on the target, or the end. */
  private say(t: number) {
    const a = this.active!
    if (!a.cue.text) return this.finish('done')
    a.cue.phase = 'say'
    a.holdUntil = t + Math.max(MIN_HOLD_MS, readMs(a.cue.text))
    a.end = Math.max(t + (a.cue.durationMs ?? SAY_MS), a.holdUntil)
    this.said.add(saidKey(a.cue))
  }

  private finish(reason: EndReason) {
    if (!this.active) return
    // Dismissals count in a row: a remark that ended any other way breaks the run.
    if (this.active.cue.kind && reason !== 'dismissed') this.dismissals = 0
    this.ended.push({ cue: this.active.cue, reason })
    this.active = null
  }

  private drop(pred: (c: Planned) => boolean, reason: DropReason & EndReason) {
    this.queue = this.queue.filter((c) => {
      if (!pred(c)) return true
      this.onDrop(c, reason)
      return false
    })
    if (this.active && pred(this.active.cue)) this.finish(reason)
  }
}
