import { type Finding, parseReview, serializeReview, textTag, type ParseResult, type Review } from '../src/format'
import { mergeReview, sameReview } from '../src/merge'
import { settled, unchanged } from '../src/decisions'
import { coded, codeOf } from '../src/i18n'
import type { EditorSession } from 'orca/frame'

// A decoded document encodes back to its exact text, so sending it makes Orca's buffer byte-identical to
// the file (Orca marks the tab clean when the buffer equals the disk text it loaded).
const raw = new WeakMap<ParseResult, string>()
// The last outside text and the tab's own edits are separate. Orca can save an earlier
// acknowledged edit while a more recent one is already on screen.
let decoded: string | undefined
let pendingTag: string | undefined
const acknowledged = new Set<string>()
/** The last text from disk that parsed. */
let onDisk: Review | undefined
let observedDisk: Review | undefined
const waiting = new Set<() => void>()
const decodeText = (text: string): ParseResult => {
  const read = parseReview(text)
  // A decision the agent already has shows as handed over, whichever build wrote the file.
  const value = read.ok ? { ...read, review: settled(read.review) } : read
  raw.set(value, text)
  if (value.ok) onDisk = value.review
  return value
}

const mergedDisk = new WeakMap<ParseResult, ParseResult>()
/** Observe the document the session actually delivered. Decoding also runs on merge inputs. */
function observe(value: ParseResult) {
  const disk = mergedDisk.get(value) ?? value
  if (!disk.ok) return
  const text = raw.get(disk)
  if (text !== undefined && text !== decoded) {
    const tag = textTag(text)
    if (tag !== pendingTag && !acknowledged.has(tag)) {
      pendingTag = undefined
      acknowledged.clear()
    }
  }
  decoded = text
  onDisk = observedDisk = disk.review
  for (const done of waiting) done()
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
 *  last outside text and recent buffer edits that Orca may still be saving. */
export const diskTags = () => [...new Set([...(decoded === undefined ? [] : [textTag(decoded)]), ...(pendingTag ? [pendingTag] : []), ...acknowledged])]

/** An outside document whose text is the review on screen, as it would be written: nothing to redraw. */
export const sameAsShown = (value: ParseResult, shown: Review | undefined) => value.ok && !!shown && raw.get(value) === serializeReview(shown)

/** Before the worker writes the submitted review: puts the tab's buffer back to `diskText`, the file as the
 *  worker just read it, so Orca sees a clean tab and simply reloads the worker's write (no unsaved dot).
 *  Not a document Orca sent: on a re-attached tab that is the unsaved buffer, not the file. The editor keeps
 *  showing its own review meanwhile; an edit made before the write lands makes the tab dirty again and is
 *  merged as usual. */
export async function revertToDisk(session: EditorSession<ParseResult>, diskText: string) {
  const value = decodeText(diskText)
  session.change(value)
  await session.flush()
  if (session.value === value) {
    refused = undefined
    observe(value)
  }
}

/** The files the tab lists without their lines, with the review each one's places (saved ones and comment boxes) are on. Set
 *  in one place (editor/github.ts adopted), read by every carry (src/gh-model.ts carryReview). */
export const held = new Map<string, Review>()

/** What every merge of this tab asks it for: the files its comment boxes are on, whose lines stay, and where to say that the
 *  two reviews together are more than a file takes. */
let tab = { boxes: (): string[] => [], tooBig: () => {} }
export const mergesFor = (x: typeof tab) => void (tab = x)
/** The last outside review kept out as too big, which Orca takes for its base all the same, and what the tab's edits were merged
 *  against then: the next merge goes by that one, or what the kept out one added would look removed here. */
let refused: { outside: string; from: Review } | undefined
const beforeRefusal = (base: Review) => refused?.outside === serializeReview(base) ? refused.from : base
/** mergeReview for this tab: too big for one file, the tab's review stays and the person is told. */
export function merged(base: Review, outside: Review, mine: Review): Review {
  try {
    return mergeReview(base, outside, mine, held, tab.boxes())
  } catch (e) {
    if (codeOf((e as Error).message) !== 'error.tooBig') throw e
    refused = { outside: serializeReview(outside), from: base }
    tab.tooBig()
    return mine
  }
}

/** A review's JSON whatever the order of its keys (a merge writes them in another order). */
function mergeTab(base: ParseResult, outside: ParseResult, mine: ParseResult): ParseResult {
  if (!outside.ok && mine.ok) return mine
  if (!base.ok || !outside.ok || !mine.ok) return outside
  const review = merged(base.review, outside.review, mine.review)
  return review === outside.review ? outside : review === mine.review ? mine : { ok: true, review }
}

const sorted = (r: Review) => JSON.stringify(r, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))
/** A missed watcher event may be recovered without replacing the person's draft. Verify that the
 *  snapshot only adds attached questions already shown in this tab and their agent's answers. */
export async function acceptDiskUpdate(session: EditorSession<ParseResult>, text: string, mine: Review): Promise<ParseResult | undefined> {
  const base = observedDisk
  const parsed = parseReview(text)
  if (!base || !parsed.ok || text === decoded) return
  const outside = parsed.review
  const clean = sorted(base) === sorted(mine)
  if (!clean && !sameReview(base, outside)) return
  const findings = outside.findings.map((f) => {
    const old = find(base, f.id)
    if (!old) return f
    const answers = f.thread.filter((entry) => entry.from === 'agent' && !old.thread.some((prev) => prev.id === entry.id))
    const thread = f.thread.filter((entry) => !answers.includes(entry))
    const requests = f.explain?.requests.flatMap((q) => {
      const prev = old.explain?.requests.find((x) => x.id === q.id)
      const { answeredAt, ...open } = q
      const wasAnswered = answeredAt && !prev?.answeredAt && answers.some((entry) => entry.requestId === q.id && entry.at === answeredAt)
      const sameQuestion = find(mine, f.id)?.explain?.requests.some((x) => x.id === q.id && x.agent && x.kind === q.kind && x.text === q.text && x.at === q.at)
      return !prev && q.agent && sameQuestion ? [] : [wasAnswered ? open : q]
    }) ?? []
    const explain = f.explain && (old.explain || requests.length || f.explain.steps.length || f.explain.answers?.length)
      ? { ...f.explain, requests }
      : undefined
    return { ...f, thread, explain }
  })
  if (!clean && sorted({ ...outside, findings }) !== sorted(base)) return
  const disk = decodeText(text)
  const previousRefusal = refused
  const from = beforeRefusal(base)
  const value = clean ? disk : mergeTab({ ok: true, review: from }, disk, { ok: true, review: mine })
  if (value.ok && value.review === mine) {
    refused = previousRefusal
    return
  }
  refused = undefined
  mergedDisk.set(value, disk)
  mergedHere.add(value)
  session.change(value)
  await session.flush()
  if (session.value !== value) return
  observe(value)
  return value
}

/** The submission on its way, held from the press until a text from disk holds it: once the tab is put back to the disk's text
 *  (revertToDisk) Orca's buffer lacks it, so Orca merges nothing of it. `sent`: what was submitted; `now`: what the tab last
 *  showed of that review, with what the person did since; `base`: its last valid text from disk; `away`: the file holds another
 *  review now, which gets nothing of it. */
let submission: { base: Review; sent: Review; now: Review; away?: true } | undefined
export const holdSubmission = (sent: Review) => void (submission = { base: onDisk ?? sent, sent: (lastSent = sent), now: sent })
/** The last submission, less each decision a text from disk has held since: one that failed for the tab (Orca gave up waiting)
 *  can still land. */
let lastSent: Review | undefined
const find = (r: Review | undefined, id: string) => r?.findings.find((f) => f.id === id)
/** Finding `a`'s decision and fix verdict are `b`'s. */
const asSaid = (a?: Finding, b?: Finding) => unchanged(a?.decision, b?.decision) && a?.fix?.verdict === b?.fix?.verdict
/** `base` with what was `sent` and arrives in `disk` after the person took it back in `mine`: what they took back, not news. */
function sinceSent(base: Review, disk: Review, mine: Review, sent = lastSent): Review {
  return {
    ...base,
    findings: base.findings.map((f) => {
      const [d, s] = [find(disk, f.id), find(sent, f.id)]
      if (!d || !s || !asSaid(d, s) || asSaid(find(mine, f.id), s)) return f
      return { ...f, decision: d.decision, ...(f.fix && d.fix && f.fix.at === d.fix.at ? { fix: { ...f.fix, verdict: d.fix.verdict } } : {}) }
    })
  }
}
export const dropSubmission = () => void (submission = undefined)
/** A submission is held, so Orca's buffer may lack it. */
export const submitting = () => !!submission
/** The file came to hold another review than the one submitted. */
export const submissionAway = () => !!submission?.away
/** The submission as it goes, with what the person did since the press, on `disk`: the text the worker just read. */
export function submitOnto(disk: Review, shown: Review | undefined): Review {
  if (!submission || submission.away || !sameReview(submission.base, disk)) throw new Error(coded('handoff.otherReview'))
  const sent = shown ?? submission.now
  submission = { base: disk, sent: (lastSent = sent), now: sent }
  return sent
}
/** The tab shows a text that does not parse in place of `shown`. */
export const hideShown = (shown: Review | undefined) => void (submission && !submission.away && shown && (submission.now = shown))
/** The review to show for a text from disk (`value`, with the tab's unsaved edits): with the submission it lacks merged in. */
export function withSubmission(value: Review, shown: Review | undefined): Review {
  if (lastSent) lastSent = { ...lastSent, findings: lastSent.findings.filter((f) => !asSaid(find(onDisk, f.id), f)) }
  if (!submission) return value
  hideShown(shown)
  const { base, sent, now: mine } = submission
  if (!sameReview(base, value)) return (submission.away = true), value
  const before = refused
  const now = merged(sinceSent(base, value, mine, sent), value, mine)
  const disk = onDisk ?? value
  // Notes, verdicts and answers on the spot count too, not only the decisions. The status is the agent's to move on.
  const holds = (a: Review, b: Review) => sorted({ ...a, status: b.status }) === sorted(b)
  const landed = () => {
    try {
      return holds(mergeReview(base, disk, sent, held, tab.boxes()), disk)
    } catch (e) {
      if (codeOf((e as Error).message) !== 'error.tooBig') throw e
      return false // a text that holds it fits its own file
    }
  }
  // A text kept out as too big, here or by Orca's merge just before: what it added is not in the tab, so the next one is still
  // merged against the base before it.
  const out = refused !== before || refused?.outside === serializeReview(disk)
  if (!landed()) return (submission = { base: out ? base : disk, sent, now }), now
  dropSubmission()
  return holds(now, value) ? value : { ...now, status: value.status } // what the person did since is an unsaved edit again
}
/** The submission did not go: what the tab shows, or showed before a text that does not parse, goes into Orca's buffer. Not over
 *  another review. */
export function giveBack(session: EditorSession<ParseResult>, shown: Review | undefined): Review | undefined {
  const was = submission
  dropSubmission()
  if (was?.away) return
  const review = shown ?? was?.now
  if (!shown && was) kept = { ok: true, review: was.base }
  if (review) session.change({ ok: true, review })
  return review
}

/** Documents Orca merged with the tab's unsaved edits: the places in them were carried already. */
export const mergedHere = new WeakSet<ParseResult>()

/** The only code that talks to Orca's document: decode, write back, merge outside writes. */
let kept: ParseResult | undefined
export async function start(conflict: () => void = () => {}) {
  const document = orca.document
  if (!document) throw new Error('this file runs as a custom editor')
  decoded = pendingTag = undefined
  acknowledged.clear()
  onDisk = observedDisk = kept = undefined
  refused = undefined
  const session = await document.session<ParseResult>({
    decode: (content) => {
      if (content.kind !== 'text') return { ok: false, errors: ['Expected a text document.'], text: '' }
      const value = decodeText(content.text)
      if (value.ok && pendingTag && textTag(content.text) === pendingTag) {
        acknowledged.add(pendingTag)
        // shortcut: keep 32 acknowledged edits, enough for Orca's debounced autosave queue.
        if (acknowledged.size > 32) acknowledged.delete(acknowledged.values().next().value!)
      }
      return value
    },
    encode: (value) => {
      const text = raw.get(value) ?? (value.ok ? serializeReview(value.review) : value.text)
      pendingTag = textTag(text)
      return { kind: 'text', text }
    },
    merge: (base, outside, mine) => {
      if (mine.ok && (!outside.ok || (base.ok && !sameReview(mine.review, outside.review)))) {
        conflict()
        throw new Error(coded('handoff.otherReview'))
      }
      const from = base.ok ? { ok: true as const, review: beforeRefusal(base.review) } : (kept ?? (outside.ok ? outside : base))
      refused = undefined
      kept = undefined
      const value = mergeTab(from.ok && outside.ok && mine.ok ? { ...from, review: sinceSent(from.review, outside.review, mine.review) } : from, outside, mine)
      if (from.ok && mine.ok && value.ok) {
        const losingDecision = !submission && mine.review.findings.some((f) => !asSaid(f, find(from.review, f.id)) && !asSaid(f, find(value.review, f.id)))
        if (losingDecision) {
          conflict()
          throw new Error(coded('handoff.otherReview'))
        }
        mergedHere.add(value)
      }
      mergedDisk.set(value, outside)
      return value
    }
  })
  session.onReplace(observe)
  observe(session.value)
  return session
}
