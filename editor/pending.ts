// A press whose host call is slow (agent.launch, terminal.sendText, a GitHub request): the control repaints
// at once as pending and ignores a second press, the call runs in the background, and its failure stays
// beside the control with a retry until the next run. Nothing else on the screen waits for it.
import type { PluginRequestInput, PluginRequestOptions, PluginRequestOutput } from 'orca'
import type { Parts } from '../src/gh-model'
import { codeOf, coded, t, text as textOf } from '../src/i18n'
import '../src/protocol'

type Big = 'review.diskText' | 'review.refreshDiff' | 'gh.fresh' | 'gh.lines' | 'file.read' | 'delta.changes'
/** A worker answer that may cross in parts (src/gh-model.ts partsOf), joined. */
export async function whole<K extends Big>(name: K, input: PluginRequestInput<K>, options?: PluginRequestOptions): Promise<Exclude<PluginRequestOutput<K>, Parts>> {
  const got = (await orca.plugin.request(name as Big, input as never, options)) as Partial<Parts>
  if (typeof got.parts !== 'string') return got as Exclude<PluginRequestOutput<K>, Parts>
  let text = ''
  for (let offset: number | undefined = 0; offset !== undefined; ) {
    const p: { text: string; next?: number } = await orca.plugin.request('answer.part', { token: got.parts, offset })
    text += p.text
    offset = p.next
  }
  return JSON.parse(text)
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
  void orca.plugin.request('review.focusTerminal', { terminalId }).catch((e: unknown) => flash(t('error.openTerminal', { error: textOf(why(e)) })))

/** A write's outcome, however long it takes: Orca gives up on a request after 2 minutes at most while the worker goes
 *  on, so the same write is asked about again (`again`: the worker answers by its id, never sends it twice) until it
 *  settles. No answer from the worker at all, twice: nobody knows whether it was sent. */
export async function answered<T>(ask: (again: boolean) => Promise<T>): Promise<T> {
  let dropped = false
  for (let again = false; ; again = true) {
    try {
      return await ask(again)
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'timeout') continue
      const msg = why(e)
      if (codeOf(msg)) throw e
      if (dropped) throw new Error(coded('gh.err.unknownOutcome', { detail: msg }))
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
