import { parseReview, serializeReview, textTag, type ParseResult, type Review } from '../src/format'
import { mergeResults, mergeReview } from '../src/merge'
import { settled } from '../src/decisions'
import type { EditorSession } from 'orca/frame'

// A decoded document encodes back to its exact text, so sending it makes Orca's buffer byte-identical to
// the file (Orca marks the tab clean when the buffer equals the disk text it loaded).
const raw = new WeakMap<ParseResult, string>()
// The last text Orca handed the tab and the last one the tab sent: a file with either text is already in the tab.
let decoded: string | undefined
let encoded: string | undefined
const waiting = new Set<() => void>()
const decodeText = (text: string): ParseResult => {
  const read = parseReview(text)
  // A decision the agent already has shows as handed over, whichever build wrote the file.
  const value = read.ok ? { ...read, review: settled(read.review) } : read
  raw.set(value, text)
  decoded = text
  for (const done of waiting) done()
  return value
}

/** Whether the tab moved on since it sent `tags` (diskTags): Orca handed it a text from disk meanwhile, or does within `ms`
 *  (an agent write it had not shown yet). False when none came (a re-attached tab started from its unsaved buffer never gets one). */
export function caughtUp(tags: string[], ms = 2000): Promise<boolean> {
  // Only a text from disk counts: one the tab wrote itself meanwhile is not the write it waits for.
  if (decoded !== undefined && !tags.includes(textTag(decoded))) return Promise.resolve(true)
  return new Promise((ok) => {
    const end = (got: boolean) => (waiting.delete(done), clearTimeout(timer), setTimeout(() => ok(got))) // the merge runs first
    const done = () => end(true)
    const timer = setTimeout(() => end(false), ms)
    waiting.add(done)
  })
}

/** Which file the tab has open, for the worker to tell copies of one review apart (Orca gives the editor no path): the
 *  texts it last had from disk and last wrote. A re-attached tab started from its unsaved buffer matches no copy until saved. */
export const diskTags = () => [decoded, encoded].filter((x): x is string => x !== undefined).map(textTag)

/** An outside document whose text is the review on screen, as it would be written: nothing to redraw. */
export const sameAsShown = (value: ParseResult, shown: Review | undefined) => value.ok && !!shown && raw.get(value) === serializeReview(shown)

/** Before the worker writes the submitted review: puts the tab's buffer back to `diskText`, the file as the
 *  worker just read it, so Orca sees a clean tab and simply reloads the worker's write (no unsaved dot).
 *  Not a document Orca sent: on a re-attached tab that is the unsaved buffer, not the file. The editor keeps
 *  showing its own review meanwhile; an edit made before the write lands makes the tab dirty again and is
 *  merged as usual. */
export async function revertToDisk(session: EditorSession<ParseResult>, diskText: string) {
  session.change(decodeText(diskText))
  await session.flush()
}

/** The files the tab lists without their lines, with the review each one's places (saved ones and comment boxes) are on. Set
 *  in one place (editor/github.ts adopted), read by every carry (src/gh-model.ts carryReview). */
export const held = new Map<string, Review>()

/** A review's JSON whatever the order of its keys (a merge writes them in another order). */
const sorted = (r: Review) => JSON.stringify(r, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))
/** The submission on its way, held from before its tab is put back to the disk's text (revertToDisk) until a text from disk
 *  holds it: meanwhile Orca's buffer lacks it, so Orca merges nothing of it. `now`: what the tab last showed, the submission
 *  with what the person did since; `base`: the last valid text from disk. */
let submission: { base: Review; now: Review } | undefined
export const holdSubmission = (base: Review, sent: Review) => void (submission = { base, now: sent })
export const dropSubmission = () => void (submission = undefined)
/** The tab shows a text that does not parse in place of `shown`. */
export const hideShown = (shown: Review | undefined) => void (submission && shown && (submission.now = shown))
/** The review to show for a text from disk: with the submission it lacks merged in. */
export function withSubmission(disk: Review, shown: Review | undefined): Review {
  if (!submission) return disk
  const now = mergeReview(submission.base, disk, shown ?? submission.now, held)
  // Notes, verdicts and answers on the spot count too, not only the decisions. The status is the agent's to move on.
  if (sorted({ ...now, status: disk.status }) === sorted(disk)) return dropSubmission(), disk
  submission = { base: disk, now }
  return now
}
/** The submission did not go: what the tab shows, or showed before a text that does not parse, goes into Orca's buffer. */
export function giveBack(session: EditorSession<ParseResult>, shown: Review | undefined): Review | undefined {
  const review = shown ?? submission?.now
  // Orca's base is the text that does not parse: the next merge goes against the last one that did.
  if (!shown && submission) kept = { ok: true, review: submission.base }
  dropSubmission()
  if (review) session.change({ ok: true, review })
  return review
}

/** Documents Orca merged with the tab's unsaved edits (mergeResults): the places in them were carried already. */
export const mergedHere = new WeakSet<ParseResult>()

/** The base the tab's edits were last merged against while an outside version that did not parse was kept out (see merge). */
let kept: ParseResult | undefined
/** The only code that talks to Orca's document: decode, write back, merge outside writes. */
export function start() {
  const document = orca.document
  if (!document) throw new Error('this file runs as a custom editor')
  return document.session<ParseResult>({
    decode: (content) => (content.kind === 'text' ? decodeText(content.text) : { ok: false, errors: ['Expected a text document.'], text: '' }),
    encode: (value) => ({ kind: 'text', text: (encoded = raw.get(value) ?? (value.ok ? serializeReview(value.review) : value.text)) }),
    merge: (base, outside, mine) => {
      // An outside version that does not parse leaves the tab's edits as they are (mergeResults) but becomes Orca's base:
      // the next merge goes against the edits' real ancestor, kept here. A base that never parsed (the launcher's form)
      // has none: the outside version stands in, so the tab's edits still win.
      const from = base.ok ? base : (kept ?? (outside.ok ? outside : base))
      kept = !outside.ok && mine.ok && from.ok ? from : undefined
      const value = mergeResults(from, outside, mine, held)
      if (from.ok && outside.ok && mine.ok) mergedHere.add(value) // a side that did not parse merged nothing
      return value
    }
  })
}
