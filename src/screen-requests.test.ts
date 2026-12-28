import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, test } from 'orca/testing'
import type { Making, ScreenSetup, SymbolWhere } from './protocol'
import { screensDir } from './screen-maker'
import { screenRequests } from './screen-requests'
import { hostedTest } from './test-jail'
import { until } from './test-repo'

const SHA = 'a'.repeat(40)
const build = { command: 'yarn build-storybook', output: 'storybook-static' }
/** What `screens.make` does without a press. It asks for the code of the pull request only when it goes on to run it. */
async function automatic(setting: string, pull: object, where: SymbolWhere) {
  const home = await mkdtemp(join(tmpdir(), 'verdict-auto-'))
  const was = { PATH: process.env.PATH, HOME: process.env.HOME }
  await mkdir(join(home, 'bin'))
  await writeFile(join(home, 'bin/gh'), `#!/bin/sh\nprintf 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n%s' '${JSON.stringify(pull)}'\n`)
  await chmod(join(home, 'bin/gh'), 0o755)
  process.env.PATH = `${join(home, 'bin')}:${was.PATH}`
  process.env.HOME = home
  try {
    const handlers: Record<string, (input: unknown, from: unknown) => Promise<{ making: Making }>> = {}
    let went = false
    screenRequests({ settings: { get: async () => setting }, panels: { handle: (name: string, fn: never) => void (handlers[name] = fn), post() {} }, log() {} } as unknown as OrcaWorkerApi, async () => ((went = true), Promise.reject(new Error('goes on'))), new AbortController().signal)
    const got = await handlers['screens.make']!({ base: 'b'.repeat(40), where, paths: ['src/A.tsx'], key: 'c'.repeat(40), build, auto: true }, { panel: { id: 'p' } }).catch((e: Error) => (/goes on/.test(e.message) ? 'runs' : Promise.reject(e)))
    return went || got === 'runs' ? 'runs' : (got as { making: Making }).making.state
  } finally {
    Object.assign(process.env, was)
    await rm(home, { recursive: true, force: true })
  }
}
test('Stop works from the press on, also while the files are still looked for, and leaves the pictures of an earlier run', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-stop-'))
  const was = process.env.HOME
  process.env.HOME = home
  const key = 'c'.repeat(40)
  const screens = [{ path: 'src/A.stories.tsx', name: 'Plain', head: '0.head.png' }]
  await mkdir(join(screensDir(home), 'made', key), { recursive: true })
  await writeFile(join(screensDir(home), 'made', key, 'made.json'), JSON.stringify(screens))
  const handlers: Record<string, (input: unknown, from: unknown) => Promise<{ making: Making }>> = {}
  let letGo = () => {}
  const held = new Promise<void>((go) => (letGo = go))
  // No Storybook in it: were it to go on, it would end with that and start nothing.
  const source = { sha: SHA, tree: async () => (await held, []), read: async () => [] }
  try {
    screenRequests({ settings: { get: async () => 'press' }, panels: { handle: (name: string, fn: never) => void (handlers[name] = fn), post() {} }, log() {} } as unknown as OrcaWorkerApi, async () => source as never, new AbortController().signal)
    const ask = { base: 'b'.repeat(40), where, paths: ['src/A.tsx'], build }
    const from = { panel: { id: 'p' } }
    const run = handlers['screens.make']!({ ...ask, key: 'c'.repeat(40) }, from)
    const second = handlers['screens.make']!({ ...ask, key: 'd'.repeat(40) }, from)
    await handlers['screens.stop']!({ key: 'c'.repeat(40) }, from)
    letGo()
    assert.deepEqual((await run).making, { state: 'stopped' })
    assert.deepEqual((await second).making, { state: 'failed', why: 'busy' })
    // Not allowed to run by itself, this only says how things are.
    assert.deepEqual((await handlers['screens.make']!({ ...ask, key, auto: true }, from)).making, { state: 'made', screens })
  } finally {
    process.env.HOME = was
    await rm(home, { recursive: true, force: true })
  }
})

const pull = (sha: string, from: string | null) => ({ head: { sha, repo: from && { full_name: from } }, base: { repo: { full_name: 'acme/shop' } } })
const where: SymbolWhere = { ref: SHA, github: { owner: 'acme', repo: 'shop', number: 7 } }

test('without a press code runs only with the setting, for a branch of the repository itself, at the commit under review', async () => {
  assert.equal(await automatic('automatic', pull(SHA, 'acme/shop'), where), 'runs')
  assert.equal(await automatic('press', pull(SHA, 'acme/shop'), where), 'none')
  assert.equal(await automatic('automatic', pull(SHA, 'someone/shop'), where), 'none', 'a fork')
  assert.equal(await automatic('automatic', pull(SHA, null), where), 'none', 'a fork that is gone')
  assert.equal(await automatic('automatic', pull('d'.repeat(40), 'acme/shop'), where), 'none', 'another commit')
  assert.equal(await automatic('automatic', pull(SHA, 'acme/shop'), { ref: SHA }), 'none', 'no pull request is known')
})

/** The requests over one repository with a Storybook, kept in `storage`; `runs`: whether one went on to make pictures, which ends at once
 *  here: neither commit can be written. */
async function asks(body: (o: { find(repo?: string): Promise<{ key: string; setup: ScreenSetup }>; make(o: { key: string; build: typeof build; auto?: true }): Promise<Making['state']>; ask(name: string, input: object): Promise<unknown>; began: Making[]; start(): void }) => Promise<void>) {
  const home = await mkdtemp(join(tmpdir(), 'verdict-asks-'))
  const was = { PATH: process.env.PATH, HOME: process.env.HOME }
  await mkdir(join(home, 'bin'))
  await writeFile(join(home, 'bin/gh'), `#!/bin/sh\nprintf 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n%s' '${JSON.stringify(pull(SHA, 'acme/shop'))}'\n`)
  await chmod(join(home, 'bin/gh'), 0o755)
  Object.assign(process.env, { PATH: `${join(home, 'bin')}:${was.PATH}`, HOME: home })
  const handlers: Record<string, (input: unknown, from: unknown) => Promise<unknown>> = {}
  const kept = new Map<string, unknown>(), began: Making[] = []
  const orca = {
    settings: { get: async () => 'automatic' }, log() {}, host: { call: async () => ({ workspaces: [], agents: [] }) },
    storage: { get: async (key: string) => kept.get(key) ?? null, set: async (key: string, value: unknown) => void kept.set(key, value) },
    panels: { handle: (name: string, fn: never) => void (handlers[name] = fn), post: (event: string, x: { making: Making }) => void (event === 'screens.live' && began.push(x.making)) }
  }
  const texts: Record<string, string> = { '.storybook/main.ts': '', 'src/A.tsx': '', 'src/A.stories.tsx': `import { A } from './A'\nexport default {}\nexport const Plain = {}` }
  const start = () => screenRequests(orca as unknown as OrcaWorkerApi, async () => ({ sha: SHA, tree: async () => Object.keys(texts), read: async (p: string) => texts[p] }) as never, new AbortController().signal)
  start()
  const at = (repo = 'shop') => ({ base: 'b'.repeat(40), where: { ...where, github: { ...where.github!, repo } }, paths: ['src/A.tsx'] })
  const ask = (name: string, input: object) => handlers[name]!(input, { panel: { id: 'p' } }) as Promise<unknown>
  try {
    await body({
      find: async (repo) => (await ask('screens.find', at(repo)) as { projects: { key: string; setup: ScreenSetup }[] }).projects[0]!,
      // The sandbox comes after what is asked here; a machine without one gets no further.
      make: async (o) => (await ask('screens.make', { ...at(), ...o }).catch((e: Error) => {
        if (e.message !== 'no sandbox') throw e
        began.push({ state: 'failed', why: 'other' })
        return { making: { state: 'running' } }
      }) as { making: Making }).making.state, ask, began, start
    })
  } finally {
    Object.assign(process.env, was)
    await rm(home, { recursive: true, force: true })
  }
}
// `screens.find` looks whether the sandbox starts, so these are not for a person's computer.
hostedTest('nothing runs without a build, nor by itself with one the person has not run by hand; only what is on the screen runs', () => asks(async ({ find, make, ask, began, start }) => {
  const { key, setup } = await find()
  assert.deepEqual(setup, { id: setup.id })
  assert.equal(await make({ key, build }), 'none')
  await ask('screens.build', { id: setup.id, build })
  assert.equal(await make({ key, build, auto: true }), 'none')
  assert.equal(await make({ key, build: { ...build, command: 'yarn other' } }), 'none')
  assert.equal(began.length, 0)
  assert.deepEqual([(await find()).setup.build, (await find('store')).setup.build], [build, undefined], 'another repository has its own')
  const ended = async (n: number) => { await until(() => began.filter((m) => m.state === 'failed').length === n, 'the end of the run') }
  assert.equal(await make({ key, build }), 'running')
  await ended(1)
  assert.deepEqual((await find()).setup.build, { ...build, ran: true })
  start() // a later day: that run is forgotten
  assert.equal(await make({ key, build, auto: true }), 'running')
  await ended(2)
  start()
  await ask('screens.build', { id: setup.id, build: { ...build, command: 'yarn other' } })
  assert.equal(await make({ key, build: { ...build, command: 'yarn other' }, auto: true }), 'none', 'changed, it waits for a press again')
  assert.equal(await make({ key, build, auto: true }), 'none')
}))
