// The thread that turns modules into scripts: whatever keeps it from starting, no page waits for it longer than it wants to, and none is left behind.
import { assert, test } from 'orca/testing'
import { compiler } from './page-modules'

/** Threads as this says: `ready`, what each new one does by itself. */
async function threads(body: (o: { threads: { ended: boolean; onmessage?: (e: object) => void; onerror?: (e: object) => void }[]; act: { fetch: (stop: AbortSignal) => Promise<unknown>; ready: (one: { onmessage?: (e: object) => void; onerror?: (e: object) => void }) => void } }) => Promise<void>) {
  const kept = { fetch: globalThis.fetch, Worker: globalThis.Worker, window: globalThis.window }
  const made: { ended: boolean }[] = []
  const act = { fetch: async (_: AbortSignal): Promise<unknown> => new Response(''), ready: (one: { onmessage?: (e: object) => void }) => one.onmessage?.({ data: 'ready' }) }
  Object.assign(globalThis, {
    window: { setTimeout: () => 0 }, fetch: (_: unknown, { signal }: { signal: AbortSignal }) => act.fetch(signal),
    Worker: class {
      ended = false
      onmessage?: (e: object) => void
      constructor() { made.push(this); setTimeout(() => act.ready(this)) }
      postMessage({ at }: { at: string }) { setTimeout(() => !this.ended && this.onmessage?.({ data: { code: at } })) }
      terminate() { this.ended = true }
    }
  })
  try {
    await body({ threads: made, act })
  } finally {
    Object.assign(globalThis, kept)
  }
}
const after = (ms: number) => { const stop = new AbortController(); setTimeout(() => stop.abort(new Error('late')), ms); return stop.signal }
const never = new AbortController().signal

test('a thread that does not start is not waited for, and the next page gets a new one', () => threads(async ({ threads, act }) => {
  const compile = compiler(never)
  const { fetch, ready } = act
  act.fetch = (stop) => new Promise((_, no) => stop.addEventListener('abort', () => no(stop.reason)))
  await assert.rejects(compile('a', '', after(10)), /late/)
  assert.equal(threads.length, 0)
  act.fetch = fetch
  act.ready = () => {}
  await assert.rejects(compile('a', '', after(10)), /late/)
  act.ready = (one) => one.onerror?.({ message: 'no thread' })
  await assert.rejects(compile('a', '', never), /no thread/)
  act.ready = ready
  assert.deepEqual([await compile('a', '', never), await compile('b', '', never)], [{ code: 'a' }, { code: 'b' }])
  assert.deepEqual(threads.map((x) => x.ended), [true, true, false])
}))

test('closing the preview ends the thread, also one that is still starting', () => threads(async ({ threads, act }) => {
  const closed = new AbortController()
  act.ready = () => closed.abort(new Error('closed'))
  await assert.rejects(compiler(closed.signal)('a', '', closed.signal), /closed/)
  assert.deepEqual(threads.map((x) => x.ended), [true])
}))
