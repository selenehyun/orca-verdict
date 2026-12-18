// A press whose host call is slow (agent.launch, terminal.sendText, a GitHub request): the control repaints
// at once as pending and ignores a second press, the call runs in the background, and its failure stays
// beside the control with a retry until the next run. Nothing else on the screen waits for it.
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
          (e: unknown) => (failed.set(key, e instanceof Error ? e.message : String(e)), false)
        )
        .finally(() => (running.delete(key), render()))
      running.set(key, p)
      render()
      return p
    }
  }
}
