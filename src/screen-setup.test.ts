import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, test } from 'orca/testing'
import { writeReply } from './ask-reply'
import type { ScreenSetup } from './protocol'
import { buildOf, screenSetups } from './screen-setup'
import { until } from './test-repo'

const [A, B] = ['a'.repeat(40), 'b'.repeat(40)]
const turbo = { command: 'yarn turbo run build-storybook --filter=web', output: 'apps/web/storybook-static' }

test('a build is one line of shell and a folder inside the repository; what a person could not see is refused', () => {
  assert.deepEqual(buildOf({ command: ' yarn build ', output: './apps/web/storybook-static/', more: 1 }), { command: 'yarn build', output: 'apps/web/storybook-static' })
  for (const output of ['', '.', '..', '../other', 'a/../../b', '/tmp/out', 'C:\\out', 'a\\b', 'a//b', '.git/out', 'a\nb', 'a\u202eb', 'x'.repeat(301), 7, undefined]) assert.equal(buildOf({ command: 'yarn build', output }), undefined, String(output))
  for (const command of ['', '  ', 'a\nb', 'a\u0000b', 'a\u200bb', 'a\u202eb', 'x'.repeat(1001), ['yarn'], undefined]) assert.equal(buildOf({ command, output: 'out' }), undefined, String(command))
  for (const value of [undefined, null, 'yarn build', []]) assert.equal(buildOf(value), undefined)
})

/** A worker's `orca` with one agent, played: `state` is what Orca says of it, `answer` its review_reply. */
async function stage(body: (s: {
  setups: ReturnType<typeof screenSetups>; again(): ReturnType<typeof screenSetups>; calls: [string, Record<string, string>][]; posts: ScreenSetup[]
  state(next?: string): void; answer(text: string): Promise<void>
}) => Promise<void>, slow = 0) {
  const home = await mkdtemp(join(tmpdir(), 'verdict-setup-'))
  const was = process.env.HOME
  process.env.HOME = home
  const life = new AbortController()
  const kept = new Map<string, unknown>(), calls: [string, Record<string, string>][] = [], posts: ScreenSetup[] = []
  let state: string | undefined = 'working', wake: (e: object) => void = () => {}
  const orca = {
    settings: { get: async () => 'claude' }, log() {},
    storage: { get: async (key: string) => structuredClone(kept.get(key)) ?? null, set: async (key: string, value: unknown) => {
      if (slow) await new Promise((r) => setTimeout(r, slow))
      kept.set(key, value)
    } },
    events: { on: (_: string, f: typeof wake) => ((wake = f), { dispose() {} }) },
    panels: { post: (_: string, setup: ScreenSetup) => void posts.push(setup) },
    host: { call: async (method: string, params: Record<string, string>) => {
      calls.push([method, params])
      if (method === 'agent.launch') return { terminalId: 't1' }
      if (method === 'agents.list') return { agents: state ? [{ terminalId: 't1', agent: 'claude', state }] : [] }
      return method === 'terminal.list' ? { terminals: [], truncated: false } : {}
    } }
  } as unknown as OrcaWorkerApi
  const next = (now?: string) => ((state = now), wake({ workspaceId: 'ws', terminalId: 't1', state: now ?? 'done' }))
  const start = () => screenSetups(orca, life.signal)
  try {
    await body({
      setups: start(), again: start, calls, posts, state: next,
      answer: async (text) => {
        const prompt = calls.filter(([m]) => m === 'agent.launch').at(-1)![1].prompt!
        await writeReply(home, /with id "([\w-]+)"/.exec(prompt)![1]!, { text, at: '' })
        next('done')
      }
    })
  } finally {
    life.abort()
    process.env.HOME = was
    await rm(home, { recursive: true, force: true })
  }
}
const search = async (s: { setups: ReturnType<typeof screenSetups> }, id = A) => {
  assert.deepEqual((await s.setups.search(id, 'apps/web', async () => 'ws')).finding, {})
  await until(async () => !!(await s.setups.now(id)).finding?.terminalId, 'the agent')
}

test('an answer is only a proposal, for its Storybook alone; run by hand it is known as run, and changed it is not', () => stage(async (s) => {
  assert.deepEqual(await s.setups.now(A), { id: A })
  await search(s)
  assert.deepEqual((await s.setups.now(A)).finding, { terminalId: 't1' })
  const { prompt } = s.calls.find(([m]) => m === 'agent.launch')![1]
  assert.ok(prompt!.includes('"apps/web"'))
  assert.equal(prompt!.includes('${'), false)
  await s.answer('```json\n{"command": "yarn turbo run build-storybook --filter=web", "output": "apps/web/storybook-static"}\n```')
  await until(async () => !(await s.setups.now(A)).finding, 'the end')
  assert.deepEqual(await s.setups.now(A), { id: A, build: turbo })
  assert.deepEqual(s.posts.at(-1), { id: A, build: turbo })
  assert.deepEqual(await s.setups.now(B), { id: B }, 'another repository or Storybook')
  // What is on the screen is what runs.
  assert.equal(await s.setups.ran(A, { ...turbo, command: 'yarn other' }), false)
  assert.equal(await s.setups.ran(B, turbo), false)
  assert.deepEqual(await s.setups.now(A), { id: A, build: turbo })
  assert.equal(await s.setups.ran(A, turbo), true)
  assert.deepEqual(await s.setups.now(A), { id: A, build: { ...turbo, ran: true } })
  assert.deepEqual(await s.setups.save(A, { ...turbo, command: 'yarn other' }), { id: A, build: { command: 'yarn other', output: turbo.output } })
  assert.deepEqual(await s.setups.save(A, { command: 'yarn other', output: '../out' }), { id: A, build: { command: 'yarn other', output: turbo.output }, refused: true })
}))
test('what the person typed stays: an answer stands beside it until they take it', () => stage(async (s) => {
  const typed = { command: 'npm run storybook:build', output: 'out' }
  await s.setups.save(A, typed)
  await search(s)
  await s.answer(JSON.stringify(turbo))
  await until(async () => !(await s.setups.now(A)).finding, 'the end')
  assert.deepEqual(await s.setups.now(A), { id: A, build: typed, found: turbo })
  assert.deepEqual(await s.setups.save(A, turbo), { id: A, build: turbo })
}))
test('an agent that finds none says why, one that ends says nothing, and without a checkout none starts', () => stage(async (s) => {
  await search(s)
  await s.answer('There is no Storybook here.')
  await until(async () => !(await s.setups.now(A)).finding, 'the answer')
  assert.deepEqual(await s.setups.now(A), { id: A, failed: { why: 'answer', out: 'There is no Storybook here.' } })
  s.state('working')
  await search(s)
  s.state() // its terminal is closed
  await until(async () => !(await s.setups.now(A)).finding, 'the end of the agent')
  assert.deepEqual(await s.setups.now(A), { id: A, failed: { why: 'ended' } })
  const launched = () => s.calls.filter(([m]) => m === 'agent.launch').length
  const before = launched()
  await s.setups.search(B, '', async () => undefined)
  await until(async () => !(await s.setups.now(B)).finding, 'no checkout')
  assert.deepEqual([await s.setups.now(B), launched()], [{ id: B, failed: { why: 'checkout' } }, before])
}))
test('Stop closes the terminal that was opened for the search and no other; a late answer changes nothing', () => stage(async (s) => {
  await search(s)
  assert.deepEqual(await s.setups.stop(A), { id: A })
  assert.deepEqual(s.calls.filter(([m]) => m === 'terminal.close').map(([, p]) => p), [{ terminalId: 't1' }])
  await s.answer(JSON.stringify(turbo))
  await new Promise((r) => setTimeout(r, 50))
  assert.deepEqual(await s.setups.now(A), { id: A })
  await s.setups.stop(A)
  assert.equal(s.calls.filter(([m]) => m === 'terminal.close').length, 1)
}))
test('Stop while the search is still being stored closes its terminal too', () => stage(async (s) => {
  await s.setups.search(A, 'apps/web', async () => 'ws')
  await until(async () => s.calls.some(([m]) => m === 'agent.launch'), 'the agent')
  await new Promise((r) => setTimeout(r, 50)) // it is open, and being stored
  assert.deepEqual(await s.setups.stop(A), { id: A })
  assert.deepEqual(s.calls.filter(([m]) => m === 'terminal.close').map(([, p]) => p), [{ terminalId: 't1' }])
}, 150))
test('a review opened while a Stop is still being stored does not bring the search back', () => stage(async (s) => {
  await search(s)
  await new Promise((r) => setTimeout(r, 300)) // it is stored
  const stopped = s.setups.stop(A)
  assert.deepEqual(await s.setups.now(A), { id: A })
  assert.deepEqual(await stopped, { id: A })
  s.state() // the terminal is gone: a search that came back would say it ended without an answer
  await new Promise((r) => setTimeout(r, 300))
  assert.deepEqual(await s.setups.now(A), { id: A })
}, 150))
test('a search goes on in the next worker', () => stage(async (s) => {
  await search(s)
  const next = s.again()
  assert.deepEqual((await next.now(A)).finding, { terminalId: 't1' })
  await s.answer(JSON.stringify(turbo))
  await until(async () => !(await next.now(A)).finding, 'the end')
  assert.deepEqual(await next.now(A), { id: A, build: turbo })
}))
