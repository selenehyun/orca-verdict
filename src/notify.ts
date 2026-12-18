// What the person hears about when they are not looking at a review: agent answers and attached
// fixes, each counted once by id, so a file read again (another status change) never says it twice.
import type { Review } from './format'

export type Marks = { answers: string[]; fixes: string[] }

/** Every agent answer (thread entry id) and attached fix (finding id + its time) in `r`. */
export function marksOf(r: Review): Marks {
  return {
    answers: r.findings.flatMap((f) => f.thread.filter((e) => e.from === 'agent').map((e) => `${f.id}/${e.id}`)),
    fixes: r.findings.flatMap((f) => (f.fix ? [`${f.id}@${f.fix.at ?? f.fix.commit ?? JSON.stringify(f.fix.hunks)}`] : []))
  }
}

/** How many answers and fixes `now` has that `before` did not. */
export function newsSince(before: Marks, now: Marks): { answers: number; fixes: number } {
  const was = (xs: string[]) => new Set(xs)
  const [a, f] = [was(before.answers), was(before.fixes)]
  return { answers: now.answers.filter((x) => !a.has(x)).length, fixes: now.fixes.filter((x) => !f.has(x)).length }
}
