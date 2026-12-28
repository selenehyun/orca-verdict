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
      postMessage(text: string) { if (text !== 'endless') setTimeout(() => !this.ended && this.onmessage?.({ data: { code: text } })) }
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

test('a thread that does not start is not waited for, and the next build gets a new one', () => threads(async ({ threads, act }) => {
  const { fetch, ready } = act
  act.fetch = (stop) => new Promise((_, no) => stop.addEventListener('abort', () => no(stop.reason)))
  await assert.rejects(compiler(new Map(), after(10))('a'), /late/)
  assert.equal(threads.length, 0)
  act.fetch = fetch
  act.ready = () => {}
  await assert.rejects(compiler(new Map(), after(10))('a'), /late/)
  act.ready = (one) => one.onerror?.({ message: 'no thread' })
  const compile = compiler(new Map(), never)
  await assert.rejects(compile('a'), /no thread/)
  act.ready = ready
  assert.deepEqual([await compile('a'), await compile('b')], [{ code: 'a' }, { code: 'b' }])
  assert.deepEqual(threads.map((x) => x.ended), [true, true, false])
}))

test('closing the preview ends the thread, also one that is still starting', () => threads(async ({ threads, act }) => {
  const closed = new AbortController()
  act.ready = () => closed.abort(new Error('closed'))
  await assert.rejects(compiler(new Map(), closed.signal)('a'), /closed/)
  assert.deepEqual(threads.map((x) => x.ended), [true])
}))

test('two builds that share a module: one that ends, or never gets an answer, holds up no other', () => threads(async ({ threads }) => {
  const done = new Map(), first = new AbortController()
  const [one, two] = [compiler(done, first.signal), compiler(done, never)]
  const stuck = one('endless'), waits = one('shared')
  assert.deepEqual(await two('shared'), { code: 'shared' })
  first.abort(new Error('ended'))
  await assert.rejects(stuck, /ended/)
  await assert.rejects(waits, /ended/)
  // What one made, the next has without a thread.
  assert.deepEqual([await compiler(done, never)('shared'), await two('other')], [{ code: 'shared' }, { code: 'other' }])
  assert.deepEqual(threads.map((x) => x.ended), [true, false])
}))
