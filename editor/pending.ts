import { waitForQuestion } from './question-wait'
import type { QuestionTicket } from '../src/question-wait'
// A press whose host call is slow (agent.launch, terminal.sendText, a GitHub request): the control repaints
// at once as pending and ignores a second press, the call runs in the background, and its failure stays
// beside the control with a retry until the next run. Nothing else on the screen waits for it.
import type { PluginRequestInput, PluginRequestOptions, PluginRequestOutput } from 'orca'
import { jsonSize, type Parts } from '../src/gh-model'
import { codeOf, coded, type Key, t, text as textOf } from '../src/i18n'
import { FRAME_KEY, type Grows, type TabIdentity, type Uploaded } from '../src/protocol'
import { setWithRoom } from '../src/storage'
import { caughtUp, diskTags } from './sync'

export const frame = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
export const frameRequest = ((name: string, input?: object, options?: PluginRequestOptions) =>
  // Orca validates the object before serializing it, including optional fields inside nested payloads.
  orca.plugin.request(name, JSON.parse(JSON.stringify({ ...input, [FRAME_KEY]: frame })), options)) as typeof orca.plugin.request

export const onFrame = ((event: string, receive: (payload: unknown) => void) =>
  orca.plugin.on(event, (payload) => {
    const target = (payload as { [FRAME_KEY]?: string } | undefined)?.[FRAME_KEY]
    if (target === undefined || target === frame) receive(payload)
  })) as typeof orca.plugin.on

/** Orca 1.4.324 and later keep a view for this tab and split pane while Orca runs. An older one, and its types, has no such methods. */
export const tabView = () => orca.document as (typeof orca.document & { getViewState?(): unknown; setViewState?(view: unknown): void }) | undefined
let identity: TabIdentity | undefined
/** Which tab and split pane this is, the same for every page Orca makes for it: Orca gives no name, so one is kept in the tab's view. Only once the document is in. */
export function tabIdentity(): TabIdentity {
  if (identity) return identity
  const at = tabView()
  if (!at?.getViewState || !at.setViewState) return {}
  const view = at.getViewState() as { tab?: unknown } | null
  if (typeof view?.tab === 'string') return (identity = { tab: view.tab })
  try {
    at.setViewState({ ...view, tab: frame })
    return (identity = { tab: frame })
  } catch {
    return {} // Orca took none: as an older one
  }
}

/** How the editor says that storage is full (editor/main.ts). */
let sayFull = () => {}
export const onFull = (say: () => void) => void (sayFull = say)
/** Every write of the editor to `orca.storage`: makes room once when it is full. That reads every record, which can take longer
 *  than Orca's 30 s on a busy machine. */
export const store = setWithRoom((key, value) => orca.storage.set(key, value), () => frameRequest('storage.free', {}, { timeoutMs: 120_000 }), () => sayFull())

let bindGate: Promise<string | undefined> = Promise.resolve(undefined)
/** The tab's bind (editor/main.ts bindHome), settling to why it was refused, or nothing once bound: every request about the
 *  tab waits for it. */
export const bindSettles = (bind: Promise<string | undefined>) => void (bindGate = bind)
/** What the worker answers without the tab's file: the bind and the status report, the running director's own requests, and
 *  what names its PR itself (a read; or how a write already sent ended). */
function needsFile(name: string, input: unknown): boolean {
  const x = input as { github?: unknown; checkout?: unknown; again?: unknown; where?: { github?: unknown }; was?: { github?: unknown } }
  if (['review.bind', 'review.reload', 'review.own', 'review.status', 'review.order', 'review.rules', 'director.plan', 'director.close', 'cursor.trace', 'cursor.use', 'gh.picture', 'screens.stop', 'screens.picture', 'screens.build', 'screens.stopSearch', 'storage.free'].includes(name)) return false
  if (name === 'symbols.find' || name === 'symbols.text' || name === 'screens.find' || name === 'screens.make' || name === 'screens.search') return !x.where?.github
  if (name === 'forms.prove' || name === 'symbols.changed') return !x.was?.github
  return name === 'gh.load' || name === 'file.read' || name === 'file.picture' || name === 'page.file' || name === 'page.library' || name === 'page.allowed' || name.startsWith('history.') ? !x.github : name === 'gh.fresh' || name === 'gh.lines' ? !!x.checkout : name === 'gh.mutate' ? !x.again : true
}
/** The code of a request that ended here, never sent (its message may be an uncoded host failure). */
const UNSENT = 'verdict_unsent'
/** Lets a request of the tab through once its bind settles. On a refused tab it ends here, with the tab's own reason: the
 *  worker would only refuse it and ask for another bind, which draws and asks again. */
async function bound(name: string, input: unknown) {
  if (name === 'review.bind') return
  const refused = await bindGate
  if (refused && needsFile(name, input)) throw Object.assign(new Error(refused), { code: UNSENT })
}
/** A request that starts from the review tab, sent once its bind settles. */
export const tab = (async (...a: Parameters<typeof orca.plugin.request>) => (await bound(a[0], a[1]), frameRequest(...a))) as typeof orca.plugin.request

type Big = 'history.find' | 'history.line' | 'history.patch' | 'history.file' | 'history.commits' | 'history.threads' | 'gh.picture' | 'screens.picture' | 'file.picture' | 'page.file' | 'page.library' | 'gh.load' | 'gh.asks' | 'ask.replies' | 'symbols.text' | 'review.reload' | 'review.diskText' | 'review.refreshDiff' | 'gh.fresh' | 'gh.lines' | 'file.read' | 'delta.changes'
/** A worker answer that may cross in parts (src/gh-model.ts partsOf), joined. `take`: asked with the length of one in parts before any comes; nothing ends it. */
export async function whole<K extends Big>(name: K, input: PluginRequestInput<K>, options?: PluginRequestOptions, take?: (size: number) => unknown): Promise<Exclude<PluginRequestOutput<K>, Parts>> {
  if (name !== 'ask.replies') await bound(name, input)
  // These inputs (the places asked about, the files to keep) can grow past a message: they cross in pieces too.
  const got = (await (name === 'gh.lines' || name === 'gh.fresh' || name === 'review.reload' ? sent(name, input as never, options) : frameRequest(name as Big, input as never, options))) as Partial<Parts>
  if (typeof got.parts !== 'string') return got as Exclude<PluginRequestOutput<K>, Parts>
  const { parts: token, size = 0 } = got
  const { signal } = options ?? {}
  let text = ''
  try {
    if (take && !take(size)) throw new Error('the answer is too large')
    for (let offset: number | undefined = 0; offset !== undefined; ) {
      signal?.throwIfAborted()
      const p: { text: string; next?: number } = await frameRequest('answer.part', { token, offset }, signal && { signal })
      text += p.text
      offset = p.next
    }
  } catch (e) {
    void frameRequest('answer.part', { token, offset: size }).catch(() => {}) // the worker keeps it no longer
    throw e
  }
  return JSON.parse(text)
}

/** Orca refuses a frame message over 64 KiB (66,560 bytes with its envelope): an input past this crosses in pieces. */
export const PIECE = 48_000
/** Orca allows 600 messages in 10 s: a call it refused before running (rate_limited) waits out the limit and goes again. */
export async function paced<T>(call: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (;;) {
    signal?.throwIfAborted()
    try {
      return await call()
    } catch (e) {
      const wait = (e as { code?: unknown; retryAfterMs?: number }).code === 'rate_limited' ? ((e as { retryAfterMs?: number }).retryAfterMs ?? 1000) : -1
      if (wait < 0) throw e
      await new Promise<void>((resolve, reject) => {
        signal?.throwIfAborted()
        const abort = () => {
          clearTimeout(timer)
          reject(signal?.reason)
        }
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', abort)
          resolve()
        }, wait)
        signal?.addEventListener('abort', abort, { once: true })
      })
    }
  }
}
/** What `orca.storage` holds under `key`. A refused call is no answer: taken for "nothing is kept", the next write would go over what is. */
export const stored = (key: string, wait?: AbortSignal) => (wait ? within(wait, () => orca.storage.get(key)) : paced(() => orca.storage.get(key)))
/** How long a review that opens waits for what is kept: then it opens without what was not read. */
export const openWait = () => AbortSignal.timeout(5_000)
/** As `paced`, but it fails when `wait` ends, also while a call is still on its way. */
export const within = <T>(wait: AbortSignal, call: () => Promise<T>) =>
  Promise.race([paced(call, wait), new Promise<never>((_, fail) => wait.addEventListener('abort', () => fail(wait.reason), { once: true }))])
/** Says once in a tab what could not be read, in one text when both are new. An animation frame comes only to a page on screen: a tab that opened hidden says it when it is first looked at. */
export function unreadNotice(now: () => { view: boolean; cursor: boolean }, say: (text: Key) => void) {
  const told = { view: false, cursor: false }
  return () => void requestAnimationFrame(() => {
    const unread = now()
    const view = unread.view && !told.view, cursor = unread.cursor && !told.cursor
    told.view ||= view
    told.cursor ||= cursor
    if (view || cursor) say(view && cursor ? 'toast.bothUnread' : view ? 'toast.viewUnread' : 'toast.cursorUnread')
  })
}
/** A request whose input grows with the review (a whole review, the code an answer reads): sent whole when it fits one
 *  message, else in pieces under a token the worker joins (src/handoff.ts unpack), as `whole` joins big answers.
 *  `asking` marks the start of the request, after any uploads. `beforeSend` checks every attempt, including after a rate-limit wait. */
export async function sent<K extends Grows>(name: K, input: Exclude<PluginRequestInput<K>, Uploaded>, options?: PluginRequestOptions, asking?: () => void, beforeSend?: () => void, ticket?: QuestionTicket): Promise<PluginRequestOutput<K>> {
  await bound(name, input)
  const size = jsonSize(input)
  const { text } = size
  let token: string | undefined
  // Orca also refuses a message of over 10,000 values (a review with very many finding ids).
  if (size.bytes > PIECE || size.values > 9_000)
    for (let i = 0; i < text.length; ) {
      let n = PIECE
      // Measured as JSON (escapes counted): more than Orca counts, so a piece never passes the limit.
      while (jsonSize(text.slice(i, i + n)).bytes > PIECE) n = Math.floor(n / 2)
      if (/[\uD800-\uDBFF]/.test(text[i + n - 1] ?? '')) n-- // a surrogate pair stays whole
      const piece = text.slice(i, i + n)
      token = (await paced(() => frameRequest('upload.part', { ...(token ? { token } : {}), name, text: piece }, options?.signal ? { signal: options.signal } : undefined), options?.signal)).token
      i += n
    }
  let first = true
  return paced(() => {
    beforeSend?.()
    if (first) asking?.()
    first = false
    return frameRequest(name as Grows, { ...(token ? { upload: token } : input as object), ...ticket } as never, options)
  }, options?.signal) as Promise<PluginRequestOutput<K>>
}

export function question<K extends 'explain.ask' | 'explain.investigate' | 'director.plan'>(name: K, input: Exclude<PluginRequestInput<K>, Uploaded>, id: string, signal: AbortSignal, beforeSend: () => void, quiet: (slow: boolean) => void) {
  return waitForQuestion(id, signal, ticket => sent(name, input, { signal, timeoutMs: 120_000 }, undefined, beforeSend, ticket),
    id => paced(() => frameRequest('question.wait', { id }, { signal, timeoutMs: 120_000 }), signal),
    id => frameRequest('question.stop', { id }), quiet)
}

/** A request about the tab's file, with the tab's tags (which file it is). Refused because the file holds a write the tab has
 *  not shown yet (handoff.notThisFile): asked once more as soon as the tab shows it, within 2 s; else the refusal stands. */
export async function ofTab<T>(ask: (tags: string[]) => Promise<T>): Promise<T> {
  const tags = diskTags()
  try {
    return await ask(tags)
  } catch (e) {
    if (codeOf(e instanceof Error ? e.message : String(e)) !== 'handoff.notThisFile' || !(await caughtUp(tags))) throw e
    return ask(diskTags())
  }
}
/** A failed host call in plain words: Orca giving up waiting, or Verdict not approved, says what to do; the
 *  rest (the worker's coded messages, other host codes a handler may pass on) keeps its own message. */
export function why(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code
  if (code === 'timeout') return coded('error.host.timeout')
  if (code === 'consent_required') return coded('error.host.consent')
  return e instanceof Error ? e.message : String(e)
}

/** Shows an agent's terminal, or says why it can't. */
export const focusTerminal = (terminalId: string, flash: (text: string) => void) =>
  void frameRequest('review.focusTerminal', { terminalId }).catch((e: unknown) => flash(t('error.openTerminal', { error: textOf(why(e)) })))

/** A write's outcome, however long it takes: Orca gives up on a request after 2 minutes at most while the worker goes
 *  on, so the same write is asked about again (`again`: the worker answers by its id, never sends it twice) until it
 *  settles. No answer from the worker at all, twice: nobody knows whether it was sent, as `unknown` says. */
export async function answered<T>(ask: (again: boolean) => Promise<T>, unknown: Key = 'gh.err.unknownOutcome'): Promise<T> {
  let dropped = false
  for (let again = false; ; again = true) {
    try {
      return await ask(again)
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'timeout') continue
      const msg = why(e)
      if (codeOf(msg) || (e as { code?: unknown } | null)?.code === UNSENT) throw e
      if (dropped) throw new Error(coded(unknown, { detail: msg }))
      dropped = true
    }
  }
}

/** Waits for a job's end event (explain.done, handoff.done, review.againEnded), which only the worker that took the job sends.
 *  The one rule for a restart: a wait is tied to the worker generation that answered its start, and a worker.started of another
 *  generation ends it, whether it came before that answer or after. A wait with no answer (`gen` undefined) ends on any later start. */
export function workerWaits() {
  let current: string | undefined
  const waits = new Map<object, { gen?: string; end: () => void }>()
  return {
    started(gen: string) {
      current = gen
      // A copy: an `end` may add a wait, which this start must not end.
      for (const [k, w] of [...waits]) if (w.gen !== gen) waits.delete(k), w.end()
    },
    /** The worker that answered a request while no start was seen yet (it was running before this editor opened). */
    seen(gen: string) {
      current ??= gen
    },
    now: () => current,
    /** `end` runs once, on a restart; the returned stop is called when the job ends any other way (done, cancel, timeout). */
    watch(gen: string | undefined, end: () => void): () => void {
      const k = {}
      if (gen && current && gen !== current) return end(), () => {}
      waits.set(k, { gen, end })
      return () => void waits.delete(k)
    },
  }
}
export const waits = workerWaits()

export type Pending = ReturnType<typeof pendingActions>

export function pendingActions(render: () => void) {
  const running = new Map<string, Promise<boolean>>()
  const failed = new Map<string, string>()
  return {
    busy: (key: string) => running.has(key),
    error: (key: string) => failed.get(key),
    /** Starts `job` unless one runs under `key` (then that one's promise): true when it finished without throwing. */
    run(key: string, job: () => Promise<unknown>): Promise<boolean> {
      const now = running.get(key)
      if (now) return now
      failed.delete(key)
      const p = Promise.resolve()
        .then(job)
        .then(
          () => true,
          (e: unknown) => (failed.set(key, why(e)), false)
        )
        .finally(() => (running.delete(key), render()))
      running.set(key, p)
      render()
      return p
    }
  }
}
