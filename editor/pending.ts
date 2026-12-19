// A press whose host call is slow (agent.launch, terminal.sendText, a GitHub request): the control repaints
// at once as pending and ignores a second press, the call runs in the background, and its failure stays
// beside the control with a retry until the next run. Nothing else on the screen waits for it.
import type { PluginRequestInput, PluginRequestOptions, PluginRequestOutput } from 'orca'
import type { Parts } from '../src/gh-model'
import { coded, t, text as textOf } from '../src/i18n'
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
