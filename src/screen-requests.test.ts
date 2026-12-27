import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, test } from 'orca/testing'
import type { Making, SymbolWhere } from './protocol'
import { screensDir } from './screen-maker'
import { screenRequests } from './screen-requests'

const SHA = 'a'.repeat(40)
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
    const got = await handlers['screens.make']!({ base: 'b'.repeat(40), where, paths: ['src/A.tsx'], key: 'c'.repeat(40), auto: true }, { panel: { id: 'p' } }).catch((e: Error) => (/goes on/.test(e.message) ? 'runs' : Promise.reject(e)))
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
    const ask = { base: 'b'.repeat(40), where, paths: ['src/A.tsx'] }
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
