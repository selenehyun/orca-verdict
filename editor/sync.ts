import { type Answer, type Decision, type ExplainRequest, type Finding, type Fix, type Note, parseReview, serializeReview, textTag, type ParseResult, type Review, type ThreadEntry } from '../src/format'
import { mergeReview, type Named, nameOf, sameFinding, sameReview, spotOf, type Tags } from '../src/merge'
import { judgedAs, newSend, settled, statusLine, unchanged } from '../src/decisions'
import { ledgerKey } from '../src/cost'
import { diffSource } from '../src/gh-model'
import { choiceLabel, questionLabel } from '../src/explain'
import { coded, codeOf, t } from '../src/i18n'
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
export const snapshotBase = () => observedDisk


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

const find = (r: Review | undefined, id: string) => r?.findings.find((f) => f.id === id)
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
export async function acceptDiskUpdate(session: EditorSession<ParseResult>, text: string, mine: Review, { pending = () => [], cleanOnly = false }: { pending?: (f: Finding) => ExplainRequest[]; cleanOnly?: boolean } = {}): Promise<ParseResult | undefined> {
  const base = observedDisk
  const parsed = parseReview(text)
  if (!base || !parsed.ok || text === decoded) return
  const outside = parsed.review
  const clean = sorted(base) === sorted(mine)
  if (!clean && (cleanOnly || !sameReview(base, outside))) return
  const posted = new Map<string, ExplainRequest[]>()
  const findings = outside.findings.map((f) => {
    const old = find(base, f.id)
    if (!old) return f
    const answers = f.thread.filter((entry) => entry.from === 'agent' && !old.thread.some((prev) => prev.id === entry.id))
    const thread = f.thread.filter((entry) => !answers.includes(entry))
    const stepIds = new Set(f.explain?.steps.filter((s) => !old.explain?.steps.some((prev) => prev.id === s.id)).map((s) => s.id))
    const replySteps = new Set<string>()
    const requests = f.explain?.requests.map((q) => {
      const prev = old.explain?.requests.find((x) => x.id === q.id)
      const { answeredAt, stepIds: links, ...open } = q
      const local = [...(find(mine, f.id)?.explain?.requests ?? []), ...pending(f)].find((x) => x.id === q.id && x.agent && x.kind === q.kind && x.text === q.text && x.at === q.at)
      if (!prev && q.agent && local) posted.set(f.id, [...(posted.get(f.id) ?? []), local])
      if (!answeredAt || prev?.answeredAt) return q
      if (q.agent && q.kind === 'trace' && (prev || local) && links?.length && links.every((id) => stepIds.has(id))) {
        links.forEach((id) => replySteps.add(id))
        return open
      }
      return answers.some((entry) => entry.requestId === q.id && entry.at === answeredAt) ? { ...open, ...(links ? { stepIds: links } : {}) } : q
    }) ?? []
    const steps = f.explain?.steps.filter((s) => !replySteps.has(s.id)) ?? []
    const explain = f.explain && (old.explain || requests.length || steps.length || f.explain.answers?.length)
      ? { ...f.explain, requests, steps }
      : undefined
    return { ...f, thread, explain }
  })
  const { id, ledgerFrom } = base
  if (!clean) {
    // The worker's first save of a walkthrough request also pins its hop. Reproduce that write
    // on the known disk base before comparing, so a pinned hop is not mistaken for unrelated edits.
    const expected = posted.size ? parseReview(serializeReview({ ...base, findings: base.findings.map((f) => {
      const requests = posted.get(f.id)
      return requests ? { ...f, explain: { ...f.explain, steps: f.explain?.steps ?? [], requests: [...(f.explain?.requests ?? []), ...requests] } } : f
    }) })) : { ok: true as const, review: base }
    if (!expected.ok || sorted({ ...outside, ...(!id && outside.id ? { id, ledgerFrom } : {}), findings }) !== sorted(expected.review)) return
  }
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

/** The last submission, less each decision a text from disk has held since: one that failed for the tab (Orca gave up waiting)
 *  can still land. */
let lastSent: Review | undefined
/** Finding `a`'s decision and fix verdict are `b`'s. */
const asSaid = (a?: Finding, b?: Finding) => unchanged(a?.decision, b?.decision) && a?.fix?.verdict === b?.fix?.verdict
/** `base` with what was `sent` and arrives in `disk` after the person took it back in `mine`: what they took back, not news. */
function sinceSent(base: Review, disk: Review, mine: Review, sent = lastSent): Review {
  if (!sent || !sameReview(base, sent)) return base
  return {
    ...base,
    findings: base.findings.map((f) => {
      const [d, s] = [find(disk, f.id), find(sent, f.id)]
      if (!d || !s || !asSaid(d, s) || asSaid(find(mine, f.id), s)) return f
      return { ...f, decision: d.decision, ...(f.fix && d.fix && f.fix.at === d.fix.at ? { fix: { ...f.fix, verdict: d.fix.verdict } } : {}) }
    })
  }
}
/** Notes, verdicts and answers on the spot count too, not only the decisions. The status is the agent's to move on. */
const holds = (a: Review, b: Review) => sorted({ ...a, status: b.status }) === sorted(b)
/** The submission on its way. What it is: the review it is of (sameReview), what was submitted (each decision with its `at`), and
 *  in the review itself what undo took back since (Finding.undid). The tab holds it from the press until the hand-off ended:
 *  once the tab is put back to the disk's text (revertToDisk) Orca's buffer lacks it, so Orca merges nothing of it. What of an
 *  arriving text is news is mergeReview's to say, here as in the worker's write (src/handoff.ts writeSubmitted).
 *  `send`: this press's id (Review.sends), which the file holds once it is written;
 *  `sent`: what was submitted; `now`: what the tab last showed of that review, with what the person did since; `base`: its last
 *  valid text from disk; `gone`: on its way to the worker (submitOnto); `landed`: a text from disk held all of it, and it stays
 *  here only for a text that does not parse; `away`: the file holds another review now, which gets nothing of it. */
let submission: { send?: string; base: Review; sent: Review; now: Review; gone?: true; landed?: true; away?: boolean; copy?: Sent; uncertain?: true; masked?: Review } | undefined
export function holdSubmission(sent: Review) {
  lastSent = sent.sends?.length ? undefined : sent
  submission = { send: sent.sends?.at(-1), base: onDisk ?? sent, sent, now: sent }
}
export function dropSubmission() {
  if (submission?.away || submission?.uncertain || (submission?.gone && !submission.landed)) storedAt = undefined // kept for when its own review is opened again
  else forget()
  submission = undefined
}
/** A submission is held that Orca's buffer may lack. */
export const submitting = () => !!submission && !submission.landed
/** The file came to hold another review than the one submitted. */
export const submissionAway = () => !!submission?.away
/** The submission as it goes, with what the person did since the press, on `disk`: the text the worker just read. */
export function submitOnto(disk: Review, shown: Review | undefined): Review {
  if (!submission || submission.away || !sameReview(submission.base, disk)) throw new Error(coded('handoff.otherReview'))
  const sent = shown ?? submission.now
  submission = { send: submission.send, base: disk, sent, now: sent, gone: true, copy: submission.copy }
  return sent
}
/** The tab shows a text that does not parse in place of `shown`. */
export function hideShown(shown: Review | undefined) {
  if (!submission || submission.away || !shown) return
  const { masked, now } = submission
  submission.now = !masked ? shown : masked === shown ? now : merged(masked, now, shown)
  if (masked) submission.masked = shown
}
/** The review to show for a text from disk (`value`, with the tab's unsaved edits): with the submission it lacks merged in. */
export function withSubmission(value: Review, shown: Review | undefined): Review {
  if (lastSent && onDisk && sameReview(lastSent, onDisk)) {
    lastSent = { ...lastSent, findings: lastSent.findings.filter((f) => !asSaid(find(onDisk, f.id), f)) }
  }
  if (!submission) return value
  hideShown(shown)
  const { send, base, sent, now: mine, gone, landed } = submission
  submission.away = !sameReview(base, value)
  if (submission.away) return value
  const disk = onDisk ?? value
  if (landed) return (submission = { ...submission, base: disk, now: value }), value
  const proof = submission.copy && tookSent(submission.copy, disk)
  if (send && gone && submission.copy && proof === undefined && storedAt) {
    const text = inWords(submission.copy, submission.copy.sent, submission.copy.notes[1])
    if (text) unsent = [...unsent.filter((x) => x.key !== storedAt), { key: storedAt, text }]
    const next = merged(sent, value, mine)
    submission = { ...submission, now: merged(base, value, mine), masked: next, uncertain: true }
    return next
  }
  const named = proof === true || (!!send && !!disk.sends?.includes(send))
  // Landed by its name: the file has had all of it, so what it lacks of it was taken away since and is no news.
  const before = refused
  const now = merged(named ? withParts(base, sent.findings.map(partOf), { status: sent.status, notes: sent.notes, sends: sent.sends }) : base, value, mine)
  const keptOut = () => refused !== before || refused?.outside === serializeReview(disk)
  // Without its name (an older build saved the file): the file holds all of it. Not before it is on its way: a saved decision sent again differs from the disk in the status alone.
  if (!named && (!(gone || (!send && keptOut())) || !holds(merged(base, disk, sent), disk))) {
    return (submission = { ...submission, base: keptOut() ? base : disk, now }), now
  }
  const next = holds(now, value) ? value : { ...now, status: value.status } // what the person did since is an unsaved edit again
  if (storedAt) unsent = unsent.filter((x) => x.key !== storedAt)
  submission = { ...submission, base: disk, now: next, landed: true, uncertain: undefined, masked: undefined }
  forget()
  return next
}
/** The submission did not go: what the tab shows, or showed before a text that does not parse, goes into Orca's buffer. Not over
 *  another review, and not when the file on screen holds it already. */
export function giveBack(session: EditorSession<ParseResult>, shown: Review | undefined): Review | undefined {
  hideShown(shown)
  const was = submission
  dropSubmission()
  if (!was || was.away || (was.landed && shown)) return
  // Orca's base is the text that does not parse: the next merge goes against the last one that did.
  if (!shown) kept = { ok: true, review: was.base }
  const review = was.masked ?? was.now
  if (was.uncertain && session.value.ok && sorted(review) === sorted(session.value.review)) return
  session.change({ ok: true, review })
  return review
}

// ---- text kept outside the file ----
// What a person wrote that neither the file nor Orca's buffer holds, in orca.storage: by kind, then the file the tab is bound to
// (another copy of the review, in another workspace, never gets it), and with the review it is of. Gone once it is not needed, or
// after KEEP_MS. A submission on its way is one kind.
const KEEP_MS = 14 * 24 * 60 * 60_000
type Kept = { of: Named }
/** A new key for one text of `kind` in `file`. */
export const keepKey = (kind: string, file: string) => `${kind}:${file}@${newSend()}`
/** A frame message holds 64 KiB: a text goes in pieces of 12,000 characters (4 bytes each at most), none cut in two. */
const PIECE = /.{1,12000}/gsu
/** Rejects when it was not kept. Any size: its pieces go first, under names of their own, so what was kept under `key` stays whole until then. */
export async function keep<T extends object>(key: string, of: Review, value: T): Promise<void> {
  const text = JSON.stringify({ ...value, of: nameOf(of) })
  const storage = orca.storage
  const previous = (await storage.get(key)) as string[] | null
  const pieces: string[] = []
  try {
    for (const piece of text.match(PIECE)!) {
      pieces.push(`${key}.p${pieces.length}-${newSend()}`)
      await storage.set(pieces.at(-1)!, piece)
    }
    await storage.set(key, pieces)
  } catch (e) {
    const saved = await storage.get(key).catch(() => pieces)
    if (JSON.stringify(saved) !== JSON.stringify(pieces)) await Promise.allSettled(pieces.map((piece) => storage.delete(piece)))
    throw e
  }
  for (const old of previous ?? []) await storage.delete(old).catch((e: unknown) => console.warn('kept text not deleted', e))
}
/** What is kept under `key`; null when it is gone, or not whole. */
export async function keptAt<T extends object>(key: string): Promise<(T & Kept) | null> {
  try {
    const pieces = (await orca.storage.get(key)) as string[] | null
    if (!pieces) return null
    const text = await Promise.all(pieces.map((k) => orca.storage.get(k)))
    return text.every((part) => typeof part === 'string') ? JSON.parse(text.join('')) : null
  } catch {
    return null
  }
}
export const discard = (key: string) => {
  const storage = orca.storage
  void storage.get(key).then(async (pieces) => {
    await storage.delete(key)
    if (Array.isArray(pieces)) for (const piece of pieces) await storage.delete(piece as string)
  }).catch((e: unknown) => console.warn('kept text not deleted', e))
}
/** The keys of `kind` in `file`, oldest first; what is too old goes, in every file. */
export async function keptIn(kind: string, file: string): Promise<string[]> {
  const madeAt = (key: string) => parseInt(/@([0-9a-z]+)[^@]*$/.exec(key)?.[1] ?? '0', 36)
  const all = (await orca.storage.keys().catch(() => [])).filter((k) => k.startsWith(`${kind}:`))
  for (const k of all) if ((kind !== 'sent' || /^sent:[\[/]/.test(k)) && Date.now() - madeAt(k) > KEEP_MS) discard(k)
  return all.filter((k) => !/\.p\d+-[^@]*$/.test(k) && Date.now() - madeAt(k) <= KEEP_MS && k.slice(0, k.lastIndexOf('@')) === `${kind}:${file}`).sort((a, b) => madeAt(a) - madeAt(b))
}

// ---- a submission whose tab goes before the worker wrote it ----
// Orca drops the frame when the tab closes or another file tab is shown, and its buffer lacks the submission by then: a copy is kept
// until the file holds it. The next frame bound to that file has it as unsaved edits again.
/** What a person wrote on one finding. */
type Part = { tags: Tags; file: string; title: string; decision?: Decision; undoneAt?: string; undid?: string[]; fix?: Pick<Fix, 'at' | 'verdict' | 'judgedAt'>; thread: ThreadEntry[]; requests: ExplainRequest[]; answers: Answer[] }
const partOf = (f: Finding): Part => ({ tags: spotOf(f), file: f.file, title: f.title, decision: f.decision, undoneAt: f.undoneAt, undid: f.undid, fix: f.fix && { at: f.fix.at, ...judgedAs(f.fix) }, thread: f.thread, requests: f.explain?.requests ?? [], answers: f.explain?.answers ?? [] })
/** `r` as if the person's parts of it were `parts`. */
const withParts = (r: Review, parts: Part[], of: Pick<Review, 'status' | 'notes' | 'sends'>): Review => ({
  ...r, ...of,
  findings: r.findings.map((f): Finding => {
    const p = parts.find((x) => sameFinding(x.tags, f))
    if (!p) return f
    const { decision: _d, undoneAt: _u, undid: _n, explain, ...rest } = f
    const { verdict: _v, judgedAt: _j, ...fix } = f.fix ?? { hunks: [] }
    return {
      ...rest, thread: p.thread,
      ...(p.decision ? { decision: p.decision } : {}), ...(p.undoneAt ? { undoneAt: p.undoneAt } : {}), ...(p.undid ? { undid: p.undid } : {}),
      ...(explain || p.requests.length || p.answers.length ? { explain: { steps: explain?.steps ?? [], requests: p.requests, ...(p.answers.length ? { answers: p.answers } : {}) } } : {}),
      ...(f.fix && f.fix.at === p.fix?.at ? { fix: { ...fix, ...judgedAs(p.fix) } } : {})
    }
  })
})
/** A submission: only the findings and notes it changed, and of their lists only the entries that differ. `send`: its id. `tag`: the
 *  file's text then, `last`: the newest submission in it. */
type Sent = Kept & { at: string; send?: string; tag?: string; last?: string; notesTag?: string; status: Review['status']; was: Part[]; sent: Part[]; notes: [was: Note[], sent: Note[]] }
/** What could not be put back, in words: for the person to copy. */
type Unsent = Kept & { text: string }
/** How long a kept submission is left to the frame that sent it: once the worker's write lands there, that frame deletes it. */
const ON_ITS_WAY_MS = 5000
let storedAt: string | undefined
const forget = () => {
  if (storedAt) discard(storedAt)
  storedAt = undefined
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** Keeps the submission for the next frame of `file`, before the tab is put back to the disk's text. Rejects (handoff.notKept) when it
 *  is not kept: the tab's edits stay where they are then. */
export async function storeSubmission(file: string | undefined, shown: Review | undefined): Promise<void> {
  if (!submission || submission.away) return
  const [was, sent] = [submission.base, shown ?? submission.now]
  const less = <T>(a: T[], b: T[]) => a.filter((x) => !b.some((y) => same(x, y)))
  const trim = (p: Part, q: Part): Part => ({ ...p, thread: less(p.thread, q.thread), requests: less(p.requests, q.requests), answers: less(p.answers, q.answers) })
  const changed = sent.findings.flatMap((f) => {
    const b = find(was, f.id)
    const [x, y] = [b && partOf(b), partOf(f)]
    return x && !same(x, y) ? [[trim(x, y), trim(y, x)] as const] : []
  })
  const notes: Sent['notes'] = [less(was.notes, sent.notes), less(sent.notes, was.notes)]
  const value: Sent = { at: new Date().toISOString(), send: submission.send, tag: decoded && textTag(decoded), last: was.sends?.at(-1), ...(notes[1].length ? { notesTag: textTag(diffSource(sent)) } : {}), status: sent.status, was: changed.map((x) => x[0]), sent: changed.map((x) => x[1]), notes, of: nameOf(was) }
  if (!file) throw new Error(coded('handoff.notKept'))
  await keep((storedAt ??= keepKey('sent', file)), was, value).catch((e: unknown) => {
    console.warn('submission not kept', e)
    throw new Error(coded('handoff.notKept'))
  })
  if (submission) submission.copy = value
}
/** Whether the file took the kept submission: it names it (Review.sends). One an older build saved may have lost the names: a
 *  decision with the time only that send stamped says yes. No: the file is still the text it was or names the submission before this
 *  one. Else nobody can tell. */
function tookSent(s: Sent, disk: Review): boolean | undefined {
  const on = (p: Part) => disk.findings.find((f) => sameFinding(p.tags, f))
  if (s.send && disk.sends?.includes(s.send)) return true
  if (!disk.sends && s.sent.some((p, i) => !!p.decision?.sentAt && p.decision.sentAt !== s.was[i]?.decision?.sentAt && on(p)?.decision?.sentAt === p.decision.sentAt)) return true
  return (s.tag && decoded !== undefined && s.tag === textTag(decoded)) || (s.last && disk.sends?.includes(s.last)) ? false : undefined
}
/** What the person wrote in `parts` and `notes`, as text to copy. */
const inWords = (s: Sent, parts: Part[], notes: Note[]) =>
  [
    ...parts.map((p) => {
      const { submitted: _s, ...d } = p.decision ?? {}
      const was = s.was.find((x) => same(x.tags, p.tags))
      const said = [
        ...(p.decision ? (same(p.decision, was?.decision) ? [] : statusLine({ decision: d, thread: [] } as unknown as Finding)) : was?.decision ? [t('status.undecided')] : []),
        ...(p.fix?.verdict && !same(p.fix, was?.fix) ? [t(p.fix.verdict === 'ok' ? 'fix.ok' : 'fix.reopen')] : []),
        ...p.thread.filter((e) => e.from === 'human').map((e) => e.text),
        ...p.requests.map((q) => q.text ?? (q.kind === 'trace' ? choiceLabel('path') : t('answer.more'))),
        ...p.answers.map(questionLabel)
      ]
      return said.length ? [`${p.file} · ${p.title}`, ...said].join('\n') : ''
    }),
    ...notes.map((n) => `${n.file}:${n.line}\n${n.text}`)
  ].filter(Boolean).join('\n\n')
/** Unsent texts of the review on screen, to copy or discard. */
export let unsent: { key: string; text: string }[] = []
export const discardUnsent = (key: string) => (discard(key), (unsent = unsent.filter((x) => x.key !== key)))
/** A submission an earlier frame of `file` left behind, put back with `put` as unsaved edits where the file lacks it; whether it
 *  goes is the person's to say again. Its copy stays until the file has it. What has no place any more, and all of one nobody can tell
 *  the fate of, is kept as text (`unsent`) instead.
 *  shortcut: one still on its way after ON_ITS_WAY_MS in another open tab comes back here too (the worker writes it once, by its id);
 *  name the sending frame in it if that is ever seen. */
export async function recallSubmission(file: string, shown: () => Review | undefined, put: (r: Review) => void, filling?: Promise<unknown>): Promise<void> {
  unsent = []
  const opening = shown()
  if (opening) {
    const legacyNames = [keyName(opening), keyName({ ...opening, id: undefined })]
    for (const key of await orca.storage.keys().catch(() => [])) {
      if (!legacyNames.some((name) => key.startsWith(`sent:${name}@`))) continue
      const old = await orca.storage.get(key).catch(() => null) as (Omit<Sent, 'sent' | 'was' | 'notes'> & { sent: Finding[]; was: Finding[]; notes?: Sent['notes'] }) | null
      const r = shown()
      if (!Array.isArray(old?.of?.findings) || !Array.isArray(old.was) || !Array.isArray(old.sent) || !r || !sameReview(old.of, r)) continue
      const legacy: Sent = { ...old, was: old.was.map(partOf), sent: old.sent.map(partOf), notes: old.notes ?? [[], []] }
      const added = <T>(before: T[], after: T[]) => after.filter((value) => !before.some((x) => same(x, value)))
      const parts = legacy.sent.map((part, i) => ({ ...part, thread: added(legacy.was[i]?.thread ?? [], part.thread), requests: added(legacy.was[i]?.requests ?? [], part.requests), answers: added(legacy.was[i]?.answers ?? [], part.answers) }))
      const text = inWords(legacy, parts, added(legacy.notes[0], legacy.notes[1]))
      if (text) unsent = [...unsent, { key, text }]
    }
  }
  for (const key of await keptIn('sent', file)) {
    const read = () => keptAt<Sent | Unsent>(key)
    const mine = (x: typeof s): x is Sent | Unsent => !!x && !!shown() && sameReview(x.of, shown()!)
    let s = await read()
    const wait = s && 'at' in s ? Date.parse(s.at) + ON_ITS_WAY_MS - Date.now() : 0
    if (wait > 0) s = (await new Promise((ok) => setTimeout(ok, Math.min(wait, ON_ITS_WAY_MS))), await read())
    if (submission || !mine(s)) continue
    if (filling && !('text' in s) && s.notes[1].some((n) => shown()!.files.some((f) => f.path === n.file && !f.hunks))) {
      await filling
      s = await read()
      if (submission || !mine(s)) continue
    }
    const now = shown()!
    const showText = (at: string, text: string) => {
      const current = shown()
      if (text && current && sameReview(now, current)) unsent = [...unsent.filter((x) => x.key !== at), { key: at, text }]
    }
    const asText = async (at: string, text: string) => {
      if (!text) return
      const existing = await keptAt<Unsent>(at)
      if (existing && 'text' in existing && existing.text !== text) at += `.${newSend()}`
      if (existing?.text !== text) await keep(at, now, { text })
      showText(at, text)
    }
    if ('text' in s) {
      unsent = [...unsent.filter((x) => x.key !== key), { key, text: s.text }]
      continue
    }
    const { send, status, sent, was, notes } = s
    const disk = onDisk && sameReview(onDisk, now) ? onDisk : now
    const took = tookSent(s, disk)
    if (took) {
      discard(key)
      continue
    }
    if (send && now.sends?.includes(send)) continue // back already, not saved yet
    const parts: Part[] = []
    const prior: Part[] = []
    const unmatched: Part[] = []
    sent.forEach((p, i) => {
      const before = was[i]!
      const finding = now.findings.find((f) => sameFinding(p.tags, f))
      if (!finding) {
        unmatched.push(p)
        return
      }
      if (p.fix?.verdict && p.fix.at !== finding.fix?.at && !same(p.fix, before.fix)) {
        const reopened = p.fix.verdict === 'reopened' && p.decision?.at === p.fix.judgedAt
        unmatched.push({ ...p, decision: reopened ? p.decision : before.decision, thread: [], requests: [], answers: [] })
        p = { ...p, fix: before.fix, ...(reopened ? { decision: before.decision, undoneAt: before.undoneAt, undid: before.undid } : {}) }
      }
      if (!same(before, p)) {
        prior.push(before)
        parts.push(p)
      }
    })
    const loose = notes[1].length && s.notesTag !== textTag(diffSource(now)) ? notes[1] : []
    const placed: Sent['notes'] = loose.length ? [[], []] : notes
    let next: Review | undefined
    if (took === false) {
      try {
        next = mergeReview(withParts(now, prior, { status: now.status, notes: placed[0] }), now, withParts(now, parts, { status, notes: placed[1], ...(send ? { sends: [...(now.sends ?? []), send] } : {}) }), held, tab.boxes())
      } catch (e) {
        if (codeOf((e as Error).message) !== 'error.tooBig') throw e
        showText(key, inWords(s, sent, notes[1]))
        continue // Keep the structured copy so a smaller review can still take it.
      }
    }
    const back = !!next && parseReview(serializeReview(next)).ok
    const left = back ? unmatched : sent
    const none = back && !!(left.length || loose.length) && !parts.length && !placed.flat().length
    try {
      if (!back) {
        const text = inWords(s, left, notes[1])
        if (text) await asText(key, text)
        else discard(key)
      } else if (left.length || loose.length) {
        // A frame can close between these writes and shrinking the submission. Retrying one part reuses its own key.
        for (const p of left) await asText(`${key}.left-${p.tags.join('_')}`, inWords(s, [p], []))
        if (loose.length) await asText(`${key}.left-notes`, inWords(s, [], loose))
        if (none) discard(key)
        else await keep(key, now, { ...s, was: prior, sent: parts, notes: placed })
      }
    } catch (e) {
      console.warn('unsent text not kept', e) // the copy is as it was: tried again at the next open
      continue
    }
    if (back && !none && !submission && shown() === now && !holds(next!, now)) put(next!)
  }
}

const keyName = (r: Review) => ledgerKey(r).slice('cost:'.length)
/** What is kept of `was`, a review without an id, under its name (cost, view and seen state) goes along to the id it got on screen
 *  (mcp/tools.ts updateReview). Only then: that name is its title and finding ids, which another review can have too.
 *  shortcut: one that got its id with no tab open starts these anew; store what tells the review with them if that matters. */
export async function adoptKept(r: Review, was: Review): Promise<void> {
  if (!r.id) return
  const old = keyName({ ...was, id: undefined })
  for (const k of await orca.storage.keys().catch(() => [])) {
    const [, kind, name, at = ''] = /^(cost|view|seen):([^@]+)(@.*)?$/s.exec(k) ?? []
    if (name !== old) continue
    const to = `${kind}:${r.id}${at}`
    try {
      const value = await orca.storage.get(k)
      if (value === null) continue
      if (kind === 'view') await orca.storage.set(`view-migrated:${r.id}`, value)
      else if ((await orca.storage.get(to)) === null) await orca.storage.set(to, value)
      await orca.storage.delete(k)
    } catch (e) {
      console.warn('kept state not moved to the review id', e)
    }
  }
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
  lastSent = undefined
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

// Drafts belong to the bound file, even when two copies of a review have the same id.
const DRAFT_TTL = 14 * 24 * 60 * 60 * 1000
const DRAFT_BYTES = 48 * 1024 // room for the host envelope in the frame's 64 KiB message
const draftPrefix = (scope: string) => `draft:${textTag(scope)}:`
type DraftValue<T> = { scope: string; value: T; savedAt?: number }
export type DraftEntry<T> = { key: string; value: T }

export async function readDrafts<T>(scope: string): Promise<DraftEntry<T>[]> {
  const now = Date.now()
  const saved: { entry: DraftEntry<T>; at: number }[] = []
  for (const key of await orca.storage.keys()) {
    if (!key.startsWith('draft:')) continue
    const legacy = Number(key.split(':').at(-2))
    if (!key.startsWith(draftPrefix(scope)) && now - legacy <= DRAFT_TTL) continue
    const value = await orca.storage.get(key) as DraftValue<T> | null
    const at = value?.savedAt ?? legacy
    if (value && now - at > DRAFT_TTL) await orca.storage.delete(key)
    else if (value?.scope === scope) saved.push({ entry: { key, value: value.value }, at })
  }
  return saved.sort((a, b) => b.at - a.at).map(({ entry }) => entry)
}

/** Each writer gets its own key. Replacing a recovered draft forks before removing the old copy,
 *  so two frames that recovered the same text can each keep their edits. */
const draftWrites = new Set<() => Promise<boolean>>()
globalThis.addEventListener?.('pagehide', () => { for (const flush of draftWrites) void flush() })
export async function flushDrafts() {
  if ((await Promise.all([...draftWrites].map((flush) => flush()))).some((saved) => !saved))
    throw new Error(t('draft.failed', { detail: '' }))
}
export function draftSlot<T>(scope: string, failed: (error: unknown) => void, restored?: DraftEntry<T>) {
  const newKey = () => `${draftPrefix(scope)}${Date.now()}:${crypto.randomUUID()}`
  let key = newKey()
  const replaced = new Set(restored ? [restored.key] : [])
  let value: T | undefined = restored?.value
  let timer: ReturnType<typeof setTimeout> | undefined
  let revision = 0
  let attempts = 0
  let accepted = 0
  let retried = false
  let chain = Promise.resolve(true)
  function flush() {
    clearTimeout(timer)
    timer = undefined
    if (revision === attempts) return chain
    const attempt = attempts = revision
    const next = value
    const target = key
    const owner = scope
    const old = [...replaced]
    chain = chain.then(async () => {
      if (next === undefined) {
        // An untouched restored draft has never written its fork key.
        if (!restored || attempt !== 1) await orca.storage.delete(target)
      }
      else {
        const json = JSON.stringify({ scope: owner, value: next, savedAt: Date.now() })
        if (new TextEncoder().encode(json).length > DRAFT_BYTES) throw new Error(t('draft.tooLong'))
        await orca.storage.set(target, JSON.parse(json))
      }
      for (const stale of old) {
        if (replaced.delete(stale)) {
          try { await orca.storage.delete(stale) }
          catch (error) { replaced.add(stale); throw error }
        }
      }
      accepted = attempt
      if (accepted === revision) draftWrites.delete(flush)
      return true
    }).catch((error) => {
      if (attempts === attempt) {
        attempts = accepted
        // Retry temporary failures without requiring another edit. Oversized values need an edit.
        if (!retried && (!(error instanceof Error) || error.message !== t('draft.tooLong'))) {
          retried = true
          timer ??= setTimeout(flush, 1500)
        }
      }
      failed(error)
      return false
    })
    return chain
  }
  function change(next?: T) {
    value = next
    revision++
    retried = false
    draftWrites.add(flush)
    timer ??= setTimeout(flush, 200)
  }
  return {
    change,
    owns: (entry: string) => key === entry || replaced.has(entry),
    move(nextScope: string) {
      if (scope === nextScope) return
      replaced.add(key)
      scope = nextScope
      key = newKey()
      change(value)
    },
    flush
  }
}
