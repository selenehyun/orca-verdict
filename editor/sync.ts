import { parseReview, serializeReview, type ParseResult, type Review } from '../src/format'
import { mergeResults } from '../src/merge'
import type { EditorSession } from 'orca/frame'

export { mergeResults, mergeReview } from '../src/merge'

// A decoded document encodes back to its exact text, so sending it makes Orca's buffer byte-identical to
// the file (Orca marks the tab clean when the buffer equals the disk text it loaded).
const raw = new WeakMap<ParseResult, string>()
const decodeText = (text: string): ParseResult => {
  const value = parseReview(text)
  raw.set(value, text)
  return value
}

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

/** The only code that talks to Orca's document: decode, write back, merge outside writes. */
export function start() {
  const document = orca.document
  if (!document) throw new Error('this file runs as a custom editor')
  return document.session<ParseResult>({
    decode: (content) => (content.kind === 'text' ? decodeText(content.text) : { ok: false, errors: ['Expected a text document.'], text: '' }),
    encode: (value) => ({ kind: 'text', text: raw.get(value) ?? (value.ok ? serializeReview(value.review) : value.text) }),
    merge: mergeResults
  })
}
