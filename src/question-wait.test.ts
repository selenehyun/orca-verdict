import { mock } from 'node:test'
import { afterEach, assert, test } from 'orca/testing'
import type { PanelRequestContext } from 'orca/worker'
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
