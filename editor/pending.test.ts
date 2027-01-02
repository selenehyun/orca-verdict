import { mock } from 'node:test'
import { assert, test } from 'orca/testing'
import { answered, pendingActions, workerWaits, unreadNotice } from './pending'
import type { Grows, TabIdentity } from '../src/protocol'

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
  assert.deepEqual(await run(late, { code: 'gh.err.changed' }), ['\u2063i18n:gh.err.changed{}', false, true])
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

test('pieces of a request that never came are dropped 5 minutes later by themselves, with no later call', async () => {
  const { unpack, uploadPart } = await import('../src/handoff')
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  try {
    const { token } = uploadPart('tab', { name: 'explain.ask', text: '{}' })
    mock.timers.tick(5 * 60_000)
    mock.timers.tick(1)
    Date.now = () => 0 // back, so that asking for it does not drop it: only the timer did
    assert.throws(() => unpack({ upload: token }, 'tab', 'explain.ask'), /is gone/)
  } finally {
    mock.timers.reset()
  }
})

test('a request input over Orca\'s 64 KiB message limit crosses in pieces, each under it, and the worker gets it whole', async () => {
  const { unpack, uploadPart } = await import('../src/handoff')
  const sizes: number[] = []
  let got: unknown
  let refuse: { name: string; code: string } | undefined // the next call Orca refuses
  ;(globalThis as { orca?: unknown }).orca = {
    plugin: {
      request: async (name: string, input: { token?: string; name: Grows; text: string }) => {
        if (refuse?.name === name) {
          const code = refuse.code
          refuse = undefined
          throw Object.assign(new Error(code), { code, retryAfterMs: 1 })
        }
        sizes.push(new TextEncoder().encode(JSON.stringify(input)).length)
        if (name === 'upload.part') return uploadPart('tab', input)
        got = unpack(input as never, 'tab', name as Grows)
        return { file: 'f' }
      }
    }
  }
  const { sent } = await import('./pending')
  const text = '대문자는 상수라서요 "quoted" \n'.repeat(8000) // about 260 kB as UTF-8
  const input = { title: 'Caps', findingIds: ['caps'], submitted: { text, base: text } }
  // A piece refused: the request was never made, so it is not one whose outcome is unknown.
  let asking = 0
  refuse = { name: 'upload.part', code: 'unavailable' }
  await assert.rejects(sent('review.handoff', input, undefined, () => asking++), /unavailable/)
  assert.equal(asking, 0)
  sizes.length = 0
  // The request itself refused once for the rate: sent again, and nothing is lost.
  refuse = { name: 'review.handoff', code: 'rate_limited' }
  assert.deepEqual(await sent('review.handoff', input, undefined, () => asking++), { file: 'f' })
  assert.deepEqual([got, asking], [input, 1])
  assert.ok(sizes.every((n) => n < 64 * 1024), `pieces: ${sizes.join(', ')}`)
  // Pieces are only for the panel that sent them and the request they are for.
  const { token } = uploadPart('tab', { name: 'review.handoff', text: '{}' })
  assert.throws(() => unpack({ upload: token }, 'other-tab', 'review.handoff'), /is gone/)
  assert.throws(() => unpack({ upload: token }, 'tab', 'agent.ask'), /is gone/)
  assert.deepEqual(unpack({ upload: token }, 'tab', 'review.handoff'), {})
})

test('a question discarded during a rate limit stays unsent', async () => {
  const { sent } = await import('./pending')
  let discarded = false
  const delivered: string[] = []
  ;(globalThis as { orca?: unknown }).orca = {
    plugin: {
      request: async (_name: string, input: { prompt: string }) => {
        if (!discarded) {
          discarded = true
          throw Object.assign(new Error('rate limited'), { code: 'rate_limited', retryAfterMs: 1 })
        }
        delivered.push(input.prompt)
        return {}
      }
    }
  }
  await assert.rejects(sent('agent.ask', { prompt: 'why A' }, undefined, undefined, () => {
    if (discarded) throw new Error('discarded')
  }), /discarded/)
  assert.deepEqual(delivered, [])
})

test('a tab whose bind was refused sends nothing that needs its file, so no request asks for another bind; bound again, it does', async () => {
  const { bindSettles, sent, tab, whole } = await import('./pending')
  const asked: string[] = []
  ;(globalThis as { orca?: unknown }).orca = { plugin: { request: async (name: string) => (asked.push(name), {}) } }
  const github = { owner: 'o', repo: 'r', number: 1 }
  const all = () => Promise.allSettled([
    whole('file.read', { ref: 'HEAD', path: 'a.ts' }),
    tab('agent.attach', { start: false }),
    sent('gh.mutate', {} as never),
    whole('gh.fresh', { github, checkout: true }),
    // Answered without the tab's file.
    sent('review.status', { text: '', tone: 'neutral' }),
    tab('gh.load', { github: github as never }),
    sent('gh.mutate', { again: true } as never),
    tab('forms.prove', { was: { github } } as never),
    tab('symbols.changed', { was: { github } } as never)
  ])
  try {
    bindSettles(Promise.resolve('why not'))
    const got = await all()
    assert.deepEqual(got.map((x) => (x.status === 'rejected' ? (x.reason as Error).message : 'sent')), ['why not', 'why not', 'why not', 'why not', 'sent', 'sent', 'sent', 'sent', 'sent'])
    assert.deepEqual(asked.sort(), ['forms.prove', 'gh.load', 'gh.mutate', 'review.status', 'symbols.changed'])
    // A write that ended here is not asked about: the worker would say it may have been sent.
    asked.length = 0
    await assert.rejects(answered((again) => sent('gh.mutate', (again ? { again } : {}) as never)), /^Error: why not$/)
    assert.deepEqual(asked, [])
  } finally {
    bindSettles(Promise.resolve(undefined))
  }
  asked.length = 0
  await all()
  assert.equal(asked.length, 9)
})

test('a bind that gave up sends nothing more: not its other pieces, nor what waits out a rate limit', async () => {
  const { sent } = await import('./pending')
  const asked: string[] = []
  const over = new AbortController()
  ;(globalThis as { orca?: unknown }).orca = { plugin: { request: async (name: string) => {
    asked.push(name)
    if (asked.length === 2) over.abort()
    if (asked.length === 2) throw Object.assign(new Error('slow down'), { code: 'rate_limited', retryAfterMs: 1 })
    return { token: 'u1' }
  } } }
  await assert.rejects(sent('review.bind', { title: 'x'.repeat(200_000), findingIds: [] }, { signal: over.signal }), /aborted/)
  assert.deepEqual(asked, ['upload.part', 'upload.part'])
})

test('cancelling a chunked request also cancels the upload that is already waiting', async () => {
  const { sent } = await import('./pending')
  const cancel = new AbortController()
  ;(globalThis as { orca?: unknown }).orca = { plugin: { request: async (name: string, _input: unknown, options?: { signal?: AbortSignal }) => {
    assert.equal(name, 'upload.part')
    assert.equal(options?.signal, cancel.signal)
    return new Promise((_, reject) => options?.signal?.addEventListener('abort', () => reject(cancel.signal.reason), { once: true }))
  } } }
  const request = sent('review.bind', { title: 'x'.repeat(80_000), findingIds: [] }, { signal: cancel.signal })
  const rejected = assert.rejects(request, /aborted/)
  await new Promise((resolve) => setImmediate(resolve))
  cancel.abort()
  await rejected
})

test('each page Orca makes for a tab names the same tab, another pane another one, and an older Orca none', async () => {
  const page = async (document: object): Promise<TabIdentity> => {
    Object.assign(globalThis, { orca: { document } })
    return ((await import(`./pending?page=${crypto.randomUUID()}`)) as typeof import('./pending')).tabIdentity()
  }
  const pane = (view: unknown) => ({ getViewState: () => view, setViewState: (next: unknown) => void (view = next) })
  const left = pane({ review: 'view:round', scroll: { diff: 40 } }), right = pane(null)
  const first = await page(left)
  assert.deepEqual(left.getViewState(), { review: 'view:round', scroll: { diff: 40 }, tab: first.tab })
  assert.deepEqual(await page(left), { tab: first.tab })
  assert.notEqual((await page(right)).tab, first.tab)
  assert.deepEqual(await page({}), {})
  assert.deepEqual(await page({ ...pane(null), setViewState: () => { throw new RangeError('view state is over 16384 characters of JSON') } }), {})
})

test('what could not be read is said once, when the page is on screen, and both in one text', () => {
  const real = globalThis.requestAnimationFrame
  let frames: (() => void)[] = []
  globalThis.requestAnimationFrame = ((f: () => void) => frames.push(f)) as typeof requestAnimationFrame
  const look = () => { for (const f of frames.splice(0)) f() }
  const opened = (view: boolean, cursor: boolean) => {
    frames = []
    const unread = { view, cursor }, said: string[] = [], page = { visible: true }
    return { unread, said, page, check: unreadNotice(() => page.visible, () => unread, (text) => void said.push(text)) }
  }
  try {
    const fine = opened(false, false)
    fine.check(), look()
    assert.deepEqual(fine.said, [])

    const both = opened(true, true)
    both.page.visible = false
    both.check(), look()
    assert.deepEqual(both.said, [], 'a frame on a hidden page does not tell')
    both.page.visible = true
    both.check(), look()
    both.check(), look()
    assert.deepEqual(both.said, ['toast.bothUnread'])

    const later = opened(true, false)
    later.check(), look()
    later.unread.cursor = true
    later.check(), look()
    assert.deepEqual(later.said, ['toast.viewUnread', 'toast.cursorUnread'])

    const read = opened(false, true)
    read.check()
    read.unread.cursor = false // read after all, before anyone looked
    look()
    assert.deepEqual(read.said, [])
  } finally {
    globalThis.requestAnimationFrame = real
  }
})
