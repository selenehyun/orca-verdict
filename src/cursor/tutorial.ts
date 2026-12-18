// The guide (design §3) as a cue script, played through the same engine. It runs on the real first
// finding, and step 3's decision is a real one. A pull-request review gets its own steps (files,
// commenting, threads, the GitHub review, the agent), with the finding steps only when there is one. Pure.
import { t } from '../i18n'
import { PRIORITY, type AnchorRef, type Cue, type ElementAnchor } from './cue'

type Where = { file: string; line: number; endLine?: number }
export type TutorialContext = {
  todo: number
  finding?: Where
  /** A pull-request review; `line` is a changed line to show the gutter "+" on. */
  pr?: { line?: Where }
}

const P = PRIORITY.tutorial
const el = (id: ElementAnchor): AnchorRef => ({ kind: 'element', id })
const linesOf = (w: Where): AnchorRef => ({ kind: 'lines', path: w.file, side: 'new', line: w.line, endLine: w.endLine ?? w.line })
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
  return steps.flatMap((make, i) => make(`${i + 1}/${steps.length}`).map((c, j) => ({ ...c, id: `tutorial:${i + 1}:${j}`, priority: P })))
}

/** The step a tutorial cue belongs to (1-based), or 0. */
export const tutorialStep = (cueId: string) => Number(/^tutorial:(\d+):/.exec(cueId)?.[1] ?? 0)
