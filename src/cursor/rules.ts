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
  /** PR mode: the hunk being studied (`path#n`), where a remark on it sits, and the warm-up's summary of it. */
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
const linesOf = (f: NonNullable<RuleContext['finding']>): AnchorRef => ({ kind: 'lines', path: f.file, side: 'new', line: f.line, endLine: f.endLine ?? f.line })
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
        cue({ form: 'highlight', target: lines, durationMs: 1000, priority: PRIORITY.walk }),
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
