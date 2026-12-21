// The fallback rules table (design §2): an instant cue plan per event, shown while the director
// thinks or when it is not there. Pure. The engine applies the rate limits; rules only gate by level.
import { PRIORITY, type AnchorRef, type Cue, type ElementAnchor } from './cue'
import { LEVELS, type CursorEvent, type Level } from './screen'
import { t, type Key } from '../i18n'
import { repeatsCard } from './interact'

export type RuleContext = {
  level: Level
  finding?: { id: string; file: string; line: number; endLine?: number; looseFix?: boolean; /** What to look at on its lines (lookAt). */ look?: string }
  walk?: { path: string; side: 'old' | 'new'; line: number; endLine?: number; note: string; at: number; total: number }
  /** PR mode: the hunk being studied (`key`: hunkKey), where a remark on it sits, and the warm-up's summary of it. */
  hunk?: { key: string; target?: AnchorRef; summary?: string }
}

/** Resting on a control says what its key does. Text from the card's own buttons, nothing new. */
export const REST_HINTS: Partial<Record<ElementAnchor, Key>> = {
  'btn.accept': 'hint.btn.accept',
  'btn.dismiss': 'hint.btn.dismiss',
  'btn.ask': 'hint.btn.ask',
  'btn.explain': 'hint.btn.explain',
  'btn.more': 'hint.btn.more',
  'bar.send': 'hint.bar.send',
  'header.level': 'hint.header.level',
  'header.help': 'hint.header.help'
}

export const atLeast = (level: Level, min: Level) => LEVELS.indexOf(level) >= LEVELS.indexOf(min)
const el = (id: ElementAnchor): AnchorRef => ({ kind: 'element', id })
type Where = { file: string; line: number; endLine?: number }
const linesOf = (w: Where): AnchorRef => ({ kind: 'lines', path: w.file, side: 'new', line: w.line, endLine: w.endLine ?? w.line })
/** One line, at most `n` characters: labels never wrap. */
export const shorten = (s: string, n = 48) => {
  const one = s.replace(/\s+/g, ' ').trim()
  const first = /^(.+?[.!?。])\s/.exec(one)?.[1] ?? one
  return first.length > n ? first.slice(0, n - 1) + '…' : first
}

/** A few words on what to look at in a finding's lines, or undefined: never its file or line number
 *  (the header and gutter show both), never the card's title or claim again, and never code (the
 *  highlighted lines already show it). First that fits whole in `n` characters: 무슨 일, then the basis
 *  quote when it is prose. Nothing fits: no words (the highlight alone). */
export function lookAt(
  f: { title: string; shortTitle?: string; claim?: string; message?: string; basis?: { quote: string }; quote?: string; line: number; endLine?: number },
  n = 30
): string | undefined {
  const card = [f.title, f.shortTitle ?? '', f.claim ?? '']
  const flagged = f.quote ? shorten(f.quote, Infinity) : ''
  return [f.message, f.basis?.quote]
    .map((s) => s && shorten(s, Infinity))
    .find((s) => !!s && [...s].length <= n && !repeatsCard(s, card) && !isCode(s, flagged))
}
/** A statement rather than words about it, or the flagged line itself. */
const isCode = (s: string, flagged: string) =>
  (!!flagged && (flagged.includes(s) || s.includes(flagged))) || /^(const|let|var|return|if|for|while|function|import|export|await|async|class)\b|[;{}]$|=>|\w\($/.test(s)

export function rulesFor(e: CursorEvent, ctx: RuleContext): Cue[] {
  const { level, finding } = ctx
  if (level === 'off') return []
  let n = 0
  const cue = (c: Omit<Cue, 'id'>): Cue => ({ id: `rule:${e.kind}:${n++}`, ...c })
  switch (e.kind) {
    case 'review-opened':
      // Returning: nothing. A ring on the status sentence would only point at what it already says.
      return []
    case 'finding-focused':
      // A fix change nobody tied to a finding is worth a look at any level.
      if (finding?.looseFix)
        return [cue({ form: 'pointer', target: el('card.fix.loose'), durationMs: 900, priority: PRIORITY.hint }), cue({ form: 'label', target: el('card.fix.loose'), text: t('cue.looseFix'), durationMs: 4000, priority: PRIORITY.hint })]
      // From normal up the finding's lines are marked when it opens (an off-screen range becomes a guide there).
      return atLeast(level, 'normal') && finding ? [cue({ form: 'highlight', target: linesOf(finding), text: t('cue.flagged'), durationMs: 1800, priority: PRIORITY.move })] : []
    case 'evidence-offscreen':
      // One chain: a guide pinned at the edge until the lines are back, then a highlight and, when the
      // finding has them, words on what to look at there (else the highlight alone).
      return finding
        ? [cue({ form: 'scroll-hint', target: linesOf(finding), arrive: 'highlight', hint: t('cue.evidence'), ...(finding.look ? { text: finding.look } : {}), durationMs: 3000, priority: PRIORITY.offscreen })]
        : [cue({ form: 'scroll-hint', target: { kind: 'viewport', edge: e.edge }, until: 'scroll', durationMs: 10_000, priority: PRIORITY.offscreen })]
    case 'rest': {
      const key = REST_HINTS[e.target as ElementAnchor]
      const text = key && t(key)
      return text ? [cue({ form: 'label', target: el(e.target as ElementAnchor), text, durationMs: 2500, priority: PRIORITY.rest })] : []
    }
    case 'dwell':
      if (!finding) return []
      if (e.seconds >= 20)
        return atLeast(level, 'normal')
          ? [cue({ form: 'pointer', target: el('btn.ask'), durationMs: 900, priority: PRIORITY.hint }), cue({ form: 'label', target: el('card.actions'), text: t('cue.unsure'), durationMs: 4000, priority: PRIORITY.hint })]
          : []
      // The mark and its words together: the caption sits beside the painted lines.
      return [cue({ form: 'highlight', target: linesOf(finding), text: t('cue.lines'), durationMs: 4000, priority: PRIORITY.hint })]
    case 'decision':
      if (e.remaining === 0)
        return [cue({ form: 'pointer', target: el('bar.send'), durationMs: 800, priority: PRIORITY.done }), cue({ form: 'label', target: el('bar.send'), text: t('cue.allDone'), durationMs: 5000, priority: PRIORITY.done })]
      if (atLeast(level, 'active') && e.decided % 3 === 0) return [cue({ form: 'label', target: el('header.status'), text: t('cue.left', { n: e.remaining }), durationMs: 3000, priority: PRIORITY.recap })]
      // The cursor goes along to the next card (its idle home moves with it); from normal up it points there first.
      return atLeast(level, 'normal') ? [cue({ form: 'pointer', target: el('card.title'), durationMs: 900, priority: PRIORITY.move })] : []
    case 'walk-step': {
      const w = ctx.walk
      if (!w) return []
      const lines: AnchorRef = { kind: 'lines', path: w.path, side: w.side, line: w.line, endLine: w.endLine ?? w.line }
      return [
        cue({ form: 'pointer', target: lines, durationMs: 600, priority: PRIORITY.walk }),
        ...(e.swept ? [] : [cue({ form: 'highlight', target: lines, durationMs: 1000, priority: PRIORITY.walk })]),
        cue({ form: 'label', target: lines, text: `${w.at + 1}/${w.total} · ${shorten(w.note, 52)}`, until: 'key', durationMs: 7000, priority: PRIORITY.walk })
      ]
    }
    case 'hunk-dwell': {
      // The warm-up's one-liner, at once (no turn); the director's plan for the same moment may replace it.
      const h = ctx.hunk
      return atLeast(level, 'normal') && h?.summary && h.target ? [cue({ form: 'label', target: h.target, text: h.summary, durationMs: 3500, priority: PRIORITY.hint, kind: 'summary', hunk: h.key })] : []
    }
    // idle and skim: the start card answers them (editor/cursor/start-card.ts), not a cue.
    default:
      return []
  }
}

// ---------- tutorial ----------
// The guide (design §3) as a cue script, played through the same engine. It runs on the real first
// finding, and step 3's decision is a real one. A pull-request review gets its own steps (files,
// commenting, threads, the GitHub review, the agent), with the finding steps only when there is one. Pure.
export type TutorialContext = {
  todo: number
  finding?: Where
  /** A pull-request review; `line` is a changed line to show the gutter "+" on. */
  pr?: { line?: Where }
}

const P = PRIORITY.tutorial
type Step = (step: string) => Omit<Cue, 'id' | 'priority'>[]

/** Each step's cues; the step number is in the cue id (`tutorial:3:1`) and ends every label as `n/total`. */
export function tutorialCues(ctx: TutorialContext): Cue[] {
  const f = ctx.finding
  const findingSteps: Step[] = f
    ? [
        (s) => [
          { form: 'highlight', target: linesOf(f), durationMs: 900 },
          { form: 'label', target: linesOf(f), text: t('tut.2', { step: s }), until: 'input', durationMs: 4000 }
        ],
        (s) => [
          { form: 'spotlight', target: el('card.actions'), dim: el('card.actions'), durationMs: 650 },
          // Waits for a real A or D (C, a comment, passes too): no timeout.
          { form: 'label', target: el('card.actions'), dim: el('card.actions'), text: t('tut.3', { step: s }), until: 'decision', durationMs: 0 }
        ]
      ]
    : []
  const say = (id: ElementAnchor, key: 'tut.pr.threads' | 'tut.pr.submit' | 'tut.pr.agent' | 'tut.pr.open', ms: number): Step => (s) => [
    { form: 'pointer', target: el(id), durationMs: 650 },
    { form: 'label', target: el(id), text: t(key, { step: s }), until: 'input', durationMs: ms }
  ]
  const plus = ctx.pr?.line
  const steps: Step[] = ctx.pr
    ? [
        (s) => [
          { form: 'spotlight', target: el('tab.files'), dim: el('tab.files'), durationMs: 650 },
          { form: 'label', target: el('tab.files'), dim: el('tab.files'), text: t('tut.pr.files', { step: s }), until: 'input', durationMs: 4500 }
        ],
        ...findingSteps,
        ...(plus
          ? [
              ((s) => [
                { form: 'highlight', target: linesOf(plus), durationMs: 900 },
                { form: 'label', target: linesOf(plus), text: t('tut.pr.plus', { step: s }), until: 'input', durationMs: 5000 }
              ]) satisfies Step
            ]
          : []),
        say('section.github', 'tut.pr.threads', 4500),
        say('btn.ghSubmit', 'tut.pr.submit', 4500),
        say('header.agent', 'tut.pr.agent', 4500),
        say('header.github', 'tut.pr.open', 4000)
      ]
    : [
        (s) => [
          { form: 'spotlight', target: el('header.status'), dim: el('header.status'), durationMs: 650 },
          { form: 'label', target: el('header.status'), dim: el('header.status'), text: t('tut.1', { n: ctx.todo, step: s }), until: 'input', durationMs: 3200 }
        ],
        ...(f
          ? [
              ...findingSteps,
              ((s) => [{ form: 'label', target: el('bar.message'), text: t('tut.4', { step: s }), durationMs: 3000 }]) satisfies Step,
              ((s) => [
                // The comment box and the hand-off badge: what "Post and hand over" does to the list.
                { form: 'pointer', target: el('btn.ask'), durationMs: 650 },
                { form: 'label', target: el('btn.ask'), text: t('tut.comment', { step: s }), durationMs: 5200 }
              ]) satisfies Step
            ]
          : []),
        (s) => [
          { form: 'pointer', target: el('bar.send'), durationMs: 650 },
          { form: 'label', target: el('bar.send'), text: t('tut.5', { step: s }), durationMs: 3600 }
        ]
      ]
  const level = el('header.level')
  steps.unshift((s) => [
    { form: 'spotlight', target: level, dim: level, durationMs: 650 },
    { form: 'label', target: level, dim: level, text: `${t('cue.levelGuide')} ${t('selectionMarks.guide')} ${s}`, until: 'input', durationMs: 6000 }
  ])
  return steps.flatMap((make, i) => make(`${i + 1}/${steps.length}`).map((c, j) => ({ ...c, id: `tutorial:${i + 1}:${j}`, priority: P })))
}

/** The step a tutorial cue belongs to (1-based), or 0. */
export const tutorialStep = (cueId: string) => Number(/^tutorial:(\d+):/.exec(cueId)?.[1] ?? 0)
