// A guide's frame: what the cursor shows for a guide cue given where its target is now. Pure, so the
// chain (pinned at the edge with the distance, flipping on overshoot, arriving, speaking) is tested
// without a screen; editor/cursor applies it.
import type { Form } from './cue'
import type { Planned } from './engine'
import { distanceText, reached, towards, type Rect } from './geometry'
import { t } from '../i18n'

export type GuideFrame = { form: Form; rect: Rect; edge?: 'top' | 'bottom'; text?: string; aside?: string }
export const jumpHint = () => t('cue.jump')

/**
 * `real`: the target's box (null while it is not built). `stand`: what stands for it meanwhile (its
 * file's section), used for direction only, never arrived at. `filesAway`: files between the code in
 * view and the target. `arrived` says the engine should move the guide on to its arrival form.
 */
export function guideFrame(
  cue: Planned,
  real: Rect | null,
  stand: Rect | null,
  view: Rect,
  filesAway = 0,
  /** File lines in view of the target's file and side, when any: the distance in real lines. */
  inView?: { from: number; to: number }
): { frame: GuideFrame | null; arrived: boolean; px: number | null } {
  const rect = real ?? stand
  if (!rect) return { frame: null, arrived: false, px: null }
  const arrived = cue.phase === 'hint' && !!real && reached(real, view)
  if (cue.phase === 'hint' && !arrived) {
    const { edge, px } = towards(rect, view)
    const rows = cue.target.kind === 'lines' ? cue.target.endLine - cue.target.line + 1 : 0
    const t = cue.target
    const lines = t.kind === 'lines' && inView ? (edge === 'top' ? inView.from - t.line : t.line - inView.to) : undefined
    const dist = distanceText(edge, px, real && rows ? real.h / rows : 20, filesAway, lines !== undefined && lines > 0 ? lines : undefined)
    return { frame: { form: 'scroll-hint', rect: view, edge, text: [dist, cue.hint ?? cue.text].filter(Boolean).join(' · '), aside: jumpHint() }, arrived, px }
  }
  if (!real) return { frame: null, arrived, px: null }
  if (cue.phase === 'say') return { frame: { form: 'label', rect: real, text: cue.text }, arrived, px: null }
  return { frame: { form: cue.arrive ?? 'pointer', rect: real }, arrived, px: null }
}

/** The key that jumps to a guide's target: a bare Enter (not composing text). */
export const isJumpKey = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; isComposing?: boolean }) =>
  e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.isComposing
