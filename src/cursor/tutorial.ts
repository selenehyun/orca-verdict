// The first-open tutorial (design §3) as a cue script, played through the same engine. It runs on
// the real first finding, and step 3's decision is a real one. Pure.
import { t } from '../i18n'
import { PRIORITY, type AnchorRef, type Cue } from './cue'

export const TUTORIAL_STEPS = 6
export type TutorialContext = { todo: number; finding?: { file: string; line: number; endLine?: number } }

const P = PRIORITY.tutorial
const el = (id: 'header.status' | 'card.actions' | 'bar.message' | 'bar.send' | 'card.claim' | 'btn.ask'): AnchorRef => ({ kind: 'element', id })
const step = (n: number) => `${n}/${TUTORIAL_STEPS}`

/** Each step's cues; the step number is in the cue id (`tutorial:3:1`) and ends every label as `n/6`. */
export function tutorialCues(ctx: TutorialContext): Cue[] {
  const f = ctx.finding
  const lines: AnchorRef = f ? { kind: 'lines', path: f.file, side: 'new', line: f.line, endLine: f.endLine ?? f.line } : el('card.claim')
  const steps: Omit<Cue, 'id' | 'priority'>[][] = [
    [
      { form: 'spotlight', target: el('header.status'), dim: el('header.status'), durationMs: 650 },
      { form: 'label', target: el('header.status'), dim: el('header.status'), text: t('tut.1', { n: ctx.todo, step: step(1) }), until: 'input', durationMs: 3200 }
    ],
    [
      { form: 'highlight', target: lines, durationMs: 900 },
      { form: 'label', target: lines, text: t('tut.2', { step: step(2) }), until: 'input', durationMs: 4000 }
    ],
    [
      { form: 'spotlight', target: el('card.actions'), dim: el('card.actions'), durationMs: 650 },
      // Waits for a real A or D (C, a comment, passes too): no timeout.
      { form: 'label', target: el('card.actions'), dim: el('card.actions'), text: t('tut.3', { step: step(3) }), until: 'decision', durationMs: 0 }
    ],
    [{ form: 'label', target: el('bar.message'), text: t('tut.4', { step: step(4) }), durationMs: 3000 }],
    [
      // The comment box and the hand-off badge: what "Post and hand over" does to the list.
      { form: 'pointer', target: el('btn.ask'), durationMs: 650 },
      { form: 'label', target: el('btn.ask'), text: t('tut.comment', { step: step(5) }), durationMs: 5200 }
    ],
    [
      { form: 'pointer', target: el('bar.send'), durationMs: 650 },
      { form: 'label', target: el('bar.send'), text: t('tut.5', { step: step(6) }), durationMs: 3600 }
    ]
  ]
  return steps.flatMap((cues, s) => cues.map((c, i) => ({ ...c, id: `tutorial:${s + 1}:${i}`, priority: P })))
}

/** The step a tutorial cue belongs to (1-based), or 0. */
export const tutorialStep = (cueId: string) => Number(/^tutorial:(\d+):/.exec(cueId)?.[1] ?? 0)
/** The tutorial is complete when its last cue ends on its own. */
export const isLastTutorialCue = (cueId: string) => cueId === `tutorial:${TUTORIAL_STEPS}:1`
