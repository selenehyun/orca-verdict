import { assert, test } from 'orca/testing'
import { answered, pendingActions, workerWaits } from './pending'

test('a press shows pending at once, a second press joins the first, the end repaints', async () => {
  let renders = 0
  let calls = 0
  let finish!: () => void
  const p = pendingActions(() => renders++)
  const job = () => (calls++, new Promise<void>((ok) => (finish = ok)))
  const first = p.run('send', job)
  assert.equal(p.busy('send'), true)
  assert.equal(renders, 1) // painted before the call returns
  const second = p.run('send', job)
  assert.equal(second, first)
  await Promise.resolve()
  assert.equal(calls, 1)
  assert.equal(p.busy('other'), false)
  finish()
  assert.equal(await first, true)
  assert.equal(p.busy('send'), false)
  assert.equal(renders, 2)
})

test('a failure stays on its key until the retry starts', async () => {
  const p = pendingActions(() => {})
  assert.equal(await p.run('send', () => Promise.reject(new Error('no session'))), false)
  assert.equal(p.error('send'), 'no session')
  let finish!: () => void
  const retry = p.run('send', () => new Promise<void>((ok) => (finish = ok)))
  assert.equal(p.error('send'), undefined)
  await Promise.resolve()
  finish()
  assert.equal(await retry, true)
})

test('a job that throws before its first await still ends as a failure', async () => {
  const p = pendingActions(() => {})
  assert.equal(await p.run('x', () => { throw new Error('sync') }), false)
  assert.equal(p.error('x'), 'sync')
  assert.equal(p.busy('x'), false)
})

test("Orca giving up on a call reads as what to do, not the host's message", async () => {
  const p = pendingActions(() => {})
  await p.run('x', () => Promise.reject(Object.assign(new Error('Request timed out after 30000ms'), { code: 'timeout' })))
  assert.equal(p.error('x'), '\u2063i18n:error.host.timeout')
})

test('a write Orca gave up waiting on is asked about, not sent again; with no worker left its outcome is unknown', async () => {
  const run = async (...script: (string | { code: string })[]) => {
    const asks: boolean[] = []
    const got = await answered(async (again) => {
      asks.push(again)
      const x = script.shift()!
      if (typeof x === 'string') return x
      throw Object.assign(new Error(x.code.startsWith('gh.') ? `\u2063i18n:${x.code}{}` : x.code), { code: x.code })
    }).catch((e: Error) => e.message)
    return [got, ...asks]
  }
  const late = { code: 'timeout' }
  assert.deepEqual(await run(late, late, 'done'), ['done', false, true, true])
  assert.deepEqual(await run(late, { code: 'gh.err.notApplied' }), ['\u2063i18n:gh.err.notApplied{}', false, true])
  assert.deepEqual(await run({ code: 'unavailable' }, { code: 'unavailable' }), ['\u2063i18n:gh.err.unknownOutcome{"detail":"unavailable"}', false, true])
})

test('a wait ends when its worker restarts, before or after the answer that named it, and not on its own start', () => {
  const w = workerWaits()
  const ended: string[] = []
  w.started('a') // the start a request woke: the job's own worker
  w.watch('a', () => ended.push('same'))
  w.watch(undefined, () => ended.push('unanswered'))
  const stop = w.watch('a', () => ended.push('stopped'))
  stop()
  w.started('b')
  w.watch('a', () => ended.push('late answer')) // worker a answered after b had started
  assert.deepEqual(ended, ['same', 'unanswered', 'late answer'])
})
