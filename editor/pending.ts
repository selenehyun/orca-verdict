// A press whose host call is slow (agent.launch, terminal.sendText, a GitHub request): the control repaints
// at once as pending and ignores a second press, the call runs in the background, and its failure stays
// beside the control with a retry until the next run. Nothing else on the screen waits for it.
import { coded } from '../src/i18n'

/** A failed host call in plain words: Orca giving up waiting, or Verdict not approved, says what to do; the
 *  rest (the worker's coded messages, other host codes a handler may pass on) keeps its own message. */
export function why(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code
  if (code === 'timeout') return coded('error.host.timeout')
  if (code === 'consent_required') return coded('error.host.consent')
  return e instanceof Error ? e.message : String(e)
}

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
