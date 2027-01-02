/** One run for all the tabs that wait for the same answer. `ready` starts it with what the first tab that may ask gives (`From`). */
export type SharedRun<Answer, From> = { controller: AbortController; waiting: number; ready: (from?: From) => void; work: Promise<Answer> }

/** The answer of the run with this key, started when there is none. `{}`: it was stopped, or is not allowed. */
export function shareRun<Answer extends object, From>(runs: Map<string, SharedRun<Answer, From>>, key: string, { signal, enabled, from, work }: {
  signal: AbortSignal
  enabled: () => Promise<boolean>
  /** What the run needs of the tab; nothing: this tab cannot start it. */
  from: () => Promise<From | undefined>
  work: (from: From, active: AbortSignal) => Promise<Answer>
}): Promise<Answer> {
  const nothing = {} as Answer
  if (signal.aborted) return Promise.resolve(nothing) // its event is over, so nothing would end this wait
  let run = runs.get(key)
  if (!run || run.controller.signal.aborted) {
    const controller = new AbortController()
    let ready!: (from?: From) => void
    const started = new Promise<From | undefined>((resolve) => { ready = resolve })
    controller.signal.addEventListener('abort', () => ready(), { once: true })
    run = { controller, waiting: 0, ready, work: started.then((x) => x === undefined || controller.signal.aborted ? nothing : work(x, controller.signal)).catch(() => nothing) }
    runs.set(key, run)
  }
  const waiting = run
  waiting.waiting++
  // A tab leaving ends only its wait. The last tab leaving ends the shared turn.
  const cancelled = AbortSignal.any([signal, waiting.controller.signal])
  return new Promise<Answer>((done) => {
    const finish = (answer: Answer) => {
      cancelled.removeEventListener('abort', cancel)
      if (--waiting.waiting === 0) {
        if (runs.get(key) === waiting) runs.delete(key)
        waiting.controller.abort()
      }
      done(answer)
    }
    const cancel = () => finish(nothing)
    cancelled.addEventListener('abort', cancel, { once: true })
    void (async () => {
      const on = await enabled()
      if (cancelled.aborted) return
      if (!on) return finish(nothing)
      const x = await from()
      if (cancelled.aborted) return
      if (x === undefined) return finish(nothing)
      waiting.ready(x)
      const answer = await waiting.work
      if (!cancelled.aborted) finish(answer)
    })()
  })
}
