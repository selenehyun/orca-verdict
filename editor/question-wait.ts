import type { QuestionTicket, QuestionWindow } from '../src/question-wait'

/** A short transport window can expire without ending the question. Reconnect by id without sending it again. */
export async function waitForQuestion<T>(
  id: string,
  signal: AbortSignal,
  start: (ticket: QuestionTicket) => Promise<T>,
  wait: (id: string) => Promise<QuestionWindow>,
  stop: (id: string) => Promise<unknown>,
  quiet: (slow: boolean) => void
): Promise<T> {
  const reconnect = (error: unknown): QuestionWindow => {
    signal.throwIfAborted()
    if ((error as { code?: unknown } | null)?.code === 'timeout') return { pending: true, quiet: true }
    throw error
  }
  /** The call limit is shared by every tab, and the question goes on meanwhile. */
  const paced = async <R>(call: () => Promise<R>): Promise<R> => {
    for (;;) {
      signal.throwIfAborted()
      try {
        return await call()
      } catch (error) {
        const { code, retryAfterMs = 1000 } = (error ?? {}) as { code?: unknown; retryAfterMs?: number }
        if (code !== 'rate_limited') throw error
        await new Promise(resolve => setTimeout(resolve, retryAfterMs))
      }
    }
  }
  const cancel = () => void stop(id).catch(() => {})
  signal.throwIfAborted()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    let answer = await paced(() => start({ verdictQuestion: id })).catch(reconnect)
    while (answer && typeof answer === 'object' && 'pending' in answer && typeof answer.pending === 'boolean') {
      signal.throwIfAborted()
      const window = answer as QuestionWindow
      if (!window.pending) {
        if (window.error !== undefined) throw new Error(window.error)
        return window.result as T
      }
      quiet(window.quiet)
      answer = await paced(() => wait(id)).catch(reconnect)
    }
    return answer as T
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
