import { mock } from 'node:test'
import { afterEach, assert, test } from 'orca/testing'
import type { PanelRequestContext } from 'orca/worker'
import { waitForQuestion } from '../editor/question-wait'
import { questionActivity, questionWindows } from './question-wait'

afterEach(() => mock.timers.reset())
const panel = { id: 'finding/window' } as PanelRequestContext['panel']
const context = (signal = new AbortController().signal) => ({ panel, signal }) as PanelRequestContext

test('one answer crosses several host windows and stays pending when its stream is quiet', async () => {
  mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const windows = questionWindows()
  let finish!: (value: string) => void
  let hearing!: () => void
  let waiting = windows.start('long-answer', context(), ({ signal }) => {
    hearing = questionActivity(signal)!
    return new Promise<string>(resolve => { finish = resolve })
  })
  await Promise.resolve()
  for (let i = 1; i <= 9; i++) {
    if (i === 6) hearing()
    mock.timers.tick(20_000)
    assert.deepEqual(await waiting, { pending: true, quiet: i >= 3 && i < 6 || i >= 8 })
    waiting = windows.wait(panel.id, 'long-answer', context().signal)
  }
  finish('The delayed answer')
  assert.deepEqual(await waiting, { pending: false, result: 'The delayed answer' })
  windows.close()
})

test('closing the host request before its window ends stops the job', async () => {
  const windows = questionWindows()
  const closing = new AbortController()
  const waiting = windows.start('closing-answer', context(closing.signal), ({ signal }) =>
    new Promise(resolve => signal.addEventListener('abort', () => resolve('stopped'))))
  await Promise.resolve()
  closing.abort()
  assert.deepEqual(await waiting, { pending: false, result: 'stopped' })
  windows.close()
})

test('a question nobody asks about again ends, though Orca never says that its tab closed', async () => {
  mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const windows = questionWindows()
  let job!: AbortSignal
  const waiting = windows.start('closed-tab', context(), ({ signal }) => (job = signal, new Promise(() => {})))
  await Promise.resolve()
  mock.timers.tick(20_000)
  await waiting
  mock.timers.tick(59_000)
  const again = windows.wait(panel.id, 'closed-tab', context().signal)
  mock.timers.tick(20_000)
  await again
  assert.equal(job.aborted, false, 'asked about again within the minute')
  mock.timers.tick(60_000)
  assert.equal(job.aborted, true)
  windows.close()
})

test('the call limit all tabs share does not fail a waiting question', async () => {
  let starts = 0
  let asked = 0
  const limited = Object.assign(new Error('Too many requests.'), { code: 'rate_limited', retryAfterMs: 1 })
  const answer = await waitForQuestion<unknown>('limited', new AbortController().signal, async () => {
    if (++starts === 1) throw limited
    return { pending: true, quiet: false }
  }, async () => {
    if (++asked < 3) throw limited
    return { pending: false, result: 'The answer' }
  }, async () => {}, () => {})
  assert.equal(answer, 'The answer')
})

test('cancelling during a rate limit does not send another wait', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const run = new AbortController()
  let polls = 0
  const answer = waitForQuestion<unknown>('cancelled', run.signal, async () => ({ pending: true, quiet: false }), async () => {
    polls++
    throw Object.assign(new Error('Too many requests.'), { code: 'rate_limited', retryAfterMs: 1000 })
  }, async () => {}, () => {})
  while (!polls) await Promise.resolve()
  await Promise.resolve()
  run.abort()
  mock.timers.tick(1000)
  await assert.rejects(answer, error => error instanceof Error && error.name === 'AbortError')
  assert.equal(polls, 1)
})
