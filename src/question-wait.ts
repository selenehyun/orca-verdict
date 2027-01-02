import type { PanelRequestContext } from 'orca/worker'
import { coded } from './i18n'

export const QUESTION_KEY = 'verdictQuestion'
export type QuestionTicket = { [QUESTION_KEY]?: string }
export type QuestionWindow = { pending: true; quiet: boolean } | { pending: false; result?: unknown; error?: string }

const activity = new WeakMap<AbortSignal, () => void>()
export const questionActivity = (signal: AbortSignal) => activity.get(signal)

/** Each host call watches part of one job. A normal window ending leaves the job running. */
export function questionWindows() {
  type Job = { controller: AbortController; result: Promise<QuestionWindow>; heard: number; waiting: number; left?: ReturnType<typeof setTimeout> }
  const jobs = new Map<string, Job>()
  const keyOf = (panel: string, id: string) => `${panel}\n${id}`
  const stop = (panel: string, id: string) => jobs.get(keyOf(panel, id))?.controller.abort()
  async function wait(panel: string, id: string, signal: AbortSignal): Promise<QuestionWindow> {
    const job = jobs.get(keyOf(panel, id))
    if (!job) return { pending: false, error: coded('worker.restarted') }
    const windowMs = 20_000
    job.waiting++
    clearTimeout(job.left)
    const until = Date.now() + windowMs
    let timer: ReturnType<typeof setTimeout> | undefined
    const abort = () => {
      // Orca also aborts on its transport deadline. It can arrive first after the machine wakes.
      if (Date.now() < until) job.controller.abort()
    }
    try {
      if (signal.aborted) abort()
      else signal.addEventListener('abort', abort, { once: true })
      return await Promise.race([job.result, new Promise<QuestionWindow>(resolve => {
        timer = setTimeout(() => resolve({ pending: true, quiet: Date.now() - job.heard >= 60_000 }), windowMs)
      })])
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      // Orca does not tell the worker that a tab closed or a frame cancelled: a question nobody asks about again ends here.
      if (!--job.waiting) {
        job.left = setTimeout(() => job.controller.abort(), 60_000)
        ;(job.left as unknown as { unref?(): void }).unref?.()
      }
    }
  }
  function start(id: string, context: PanelRequestContext, run: (context: PanelRequestContext) => unknown) {
    context.signal.throwIfAborted()
    const key = keyOf(context.panel.id, id)
    if (!jobs.has(key)) {
      const controller = new AbortController()
      const job: Job = {
        controller,
        heard: Date.now(),
        waiting: 0,
        result: Promise.resolve().then(() => run({ ...context, signal: controller.signal })).then(
          result => ({ pending: false as const, result }),
          (error: unknown) => ({ pending: false as const, error: error instanceof Error ? error.message : String(error) })
        ).finally(() => {
          // Retain completed results across a lost transport response or a sleeping frame.
          const expired = setTimeout(() => { if (jobs.get(key) === job) jobs.delete(key) }, 10 * 60_000)
          ;(expired as unknown as { unref?(): void }).unref?.()
        })
      }
      activity.set(controller.signal, () => { job.heard = Date.now() })
      jobs.set(key, job)
    }
    return wait(context.panel.id, id, context.signal)
  }
  return { start, wait, stop, close: () => {
    for (const job of jobs.values()) job.controller.abort()
    jobs.clear()
  } }
}
