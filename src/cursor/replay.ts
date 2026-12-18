// Replays a measured review session (PR 5108: the actions, the director's real latencies and plans)
// through the engine and the controller's decisions, to count how the cursor moves. Tests only.
import { t } from '../i18n'
import type { AnchorRef, Cue } from './cue'
import { COALESCE_MS, CueEngine, RESPONSE_GAP_MS, type Planned } from './engine'
import { rulesFor } from './rules'
import type { CursorEvent, Level } from './screen'

type Engine = Pick<CueEngine, 'changeScreen' | 'user' | 'update' | 'nextWakeAt' | 'arrive' | 'toGuide' | 'current' | 'budget'> & {
  offer(cues: Cue[], source: Planned['source'], screen?: number, askedAt?: number): number
  screen: number
  waiting?: boolean
}
type Act = { at: number; do: 'j' | 'k' | 'scroll' | 'key' | 'decide' }

const findings = ['magic-retries', 'abort-listener-leak', 'lost-attempts', 'no-jitter', 'post-not-idempotent', 'sleep-already-aborted'].map((id, i) => ({ id, file: `src/api/${i % 2 ? 'retry' : 'client'}.ts`, line: 10 + 7 * i, endLine: 13 + 7 * i }))
/** The traced actions (seconds): J/K, scrolling, ? then Esc, two decisions. */
export const ACTS: Act[] = (
  [
    [3, 'j'], [6, 'j'], [6.4, 'j'], [9, 'scroll'], [10.5, 'scroll'], [13, 'k'], [16, 'key'], [18, 'scroll'], [20, 'key'], [22, 'key'],
    [24, 'decide'], [27, 'j'], [29, 'scroll'], [30, 'scroll'], [33, 'j'], [33.5, 'k'], [36, 'decide'], [40, 'j'], [48, 'j'], [49, 'scroll'], [56, 'k']
  ] as const
).map(([s, d]) => ({ at: s * 1000, do: d }))
/** The director's measured answer times on that session (ms), used in turn. */
const LATENCY = [1594, 1836, 1971, 1130, 1559, 1662, 1712, 808, 969, 1264, 1352, 1495, 1540, 1793, 1614]
const END = 62_000

const linesOf = (f: (typeof findings)[number], shift = 0): AnchorRef => ({ kind: 'lines', path: f.file, side: 'new', line: f.line + shift, endLine: f.endLine })
/** What the director answered for each kind of moment on that session. */
function plan(e: CursorEvent, f: (typeof findings)[number], n: number): Cue[] {
  const id = (i: number) => `director:${n}:${i}`
  if (e.kind === 'finding-focused' || e.kind === 'evidence-offscreen')
    return [{ id: id(0), form: 'scroll-hint', target: linesOf(f, 1), arrive: 'highlight', text: t('cue.retryFixed'), durationMs: 3000, priority: 60 }]
  if (e.kind === 'dwell' && e.seconds < 20)
    return [
      { id: id(0), form: 'highlight', target: linesOf(f), durationMs: 1400, priority: 40 },
      { id: id(1), form: 'label', target: linesOf(f), text: t('cue.twoLines'), durationMs: 4000, priority: 40 }
    ]
  if (e.kind === 'dwell') return [{ id: id(0), form: 'pointer', target: { kind: 'element', id: 'btn.ask' }, durationMs: 1000, priority: 40 }, { id: id(1), form: 'label', target: { kind: 'element', id: 'btn.ask' }, text: t('cue.askC'), durationMs: 4000, priority: 40 }]
  if (e.kind === 'decision') return [{ id: id(0), form: 'pointer', target: { kind: 'element', id: 'card.title' }, durationMs: 900, priority: 10 }]
  return []
}

/** `shortShare`: cues gone in under a second; `shortUnasked`: of those, ones the person did not end. */
export type Metrics = { moves: number; perMin: number; shortShare: number; shortUnasked: number; burstSeconds: number; bySource: Record<string, number> }

/** Runs the session; `fixed` turns on the controller's side of the fix (asks coalesced, stale plans
 *  dropped, the cursor staying put for a cue about to start). */
export function replay(make: (now: () => number, level: Level) => Engine, fixed: boolean, level: Level = 'normal'): Metrics {
  let t = 0
  const e = make(() => t, level)
  let at = 0
  let inView = true
  let lastFocus = 0
  let lastKey = ''
  let asked = 0
  const timers: { at: number; run: () => void }[] = []
  const later = (ms: number, run: () => void) => timers.push({ at: t + ms, run })
  const finding = () => findings[((at % findings.length) + findings.length) % findings.length]
  const ctx = () => ({ level, finding: finding() })

  const ask = (ev: CursorEvent) => {
    const b = e.budget()
    if (!b.speak && !b.move && ev.kind !== 'evidence-offscreen') return
    const key = `${finding().id}|${ev.kind}|${'seconds' in ev ? ev.seconds : ''}`
    if (key === lastKey) return
    lastKey = key
    const version = e.screen
    const askedAt = t
    const cues = plan(ev, finding(), asked)
    later(LATENCY[asked++ % LATENCY.length], () => {
      if (!cues.length || (fixed && lastKey !== key)) return
      e.offer(cues, 'director', version, askedAt)
    })
  }
  let askTimer: { at: number; run: () => void } | null = null
  const signal = (ev: CursorEvent) => {
    if (ev.kind === 'finding-focused' || ev.kind === 'review-opened') e.changeScreen()
    if (ev.kind === 'decision') {
      e.user('decision')
      e.changeScreen()
    }
    const cues = rulesFor(ev, ctx())
    if (cues.length) e.offer(cues, 'rule')
    if (!fixed) return ask(ev)
    if (askTimer) timers.splice(timers.indexOf(askTimer), 1)
    later(COALESCE_MS, () => ask(ev))
    askTimer = timers[timers.length - 1]
  }
  const focus = (d: number) => {
    at += d
    lastFocus = t
    inView = false // each finding's evidence starts below the card
    const mine = lastFocus
    signal({ kind: 'finding-focused', id: finding().id })
    later(1500, () => mine === lastFocus && !inView && signal({ kind: 'evidence-offscreen', edge: 'bottom' }))
    for (const s of [8, 20]) later(s * 1000, () => mine === lastFocus && signal({ kind: 'dwell', seconds: s }))
  }

  signal({ kind: 'review-opened', returning: true })
  later(1980, () => signal({ kind: 'evidence-offscreen', edge: 'bottom' }))
  inView = false
  const acts = [...ACTS]
  let shownId = 'idle'
  let since = 0
  let moves = 0
  const segments: { ms: number; acted: boolean }[] = []
  const bySource: Record<string, number> = {}
  const moveTimes: number[] = []
  for (; t <= END; t += 10) {
    const acted = acts.length > 0 && acts[0].at <= t && acts[0].do !== 'scroll'
    while (acts.length && acts[0].at <= t) {
      const a = acts.shift()!
      if (a.do === 'j' || a.do === 'k') {
        e.user('key')
        focus(a.do === 'j' ? 1 : -1)
      } else if (a.do === 'scroll') {
        e.user('scroll')
        inView = true
      } else if (a.do === 'key') e.user('key')
      else {
        focus(1)
        signal({ kind: 'decision', id: finding().id, state: 'accepted', decided: 1, remaining: 9 })
      }
    }
    for (const due of timers.filter((x) => x.at <= t)) {
      timers.splice(timers.indexOf(due), 1)
      due.run()
    }
    let { cue } = e.update()
    if (cue && !cue.phase && cue.target.kind === 'lines' && !inView) {
      e.toGuide()
      cue = e.update().cue
    }
    if (cue?.phase === 'hint' && inView) e.arrive()
    let id = cue ? `${cue.source}:${cue.id}` : 'idle'
    const wake = e.nextWakeAt()
    if (!cue && fixed && shownId !== 'idle' && e.waiting && wake !== null && wake - t <= RESPONSE_GAP_MS) id = shownId
    if (id !== shownId) {
      if (shownId !== 'idle') segments.push({ ms: t - since, acted })
      if (id !== 'idle') bySource[cue!.source] = (bySource[cue!.source] ?? 0) + 1
      moves++
      moveTimes.push(t)
      shownId = id
      since = t
    }
  }
  // Seconds in which the cursor changed what it shows two or more times.
  let burstSeconds = 0
  for (let s = 0; s < END; s += 1000) if (moveTimes.filter((x) => x >= s && x < s + 1000).length >= 2) burstSeconds++
  const share = (n: number) => Math.round((n / Math.max(1, segments.length)) * 100) / 100
  const short = segments.filter((x) => x.ms < 1000)
  return { moves, perMin: Math.round((moves / (END / 60_000)) * 10) / 10, shortShare: share(short.length), shortUnasked: share(short.filter((x) => !x.acted).length), burstSeconds, bySource }
}
