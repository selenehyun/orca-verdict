import { existsSync } from 'node:fs'
import fs, { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import { assert } from 'orca/testing'
import { make, made, MakeError, pictureBytes, tidy, type Order } from './screen-maker'
import { lockScreens, publishScreens } from './screen-store'

const side = { files: ['.storybook/main.ts', 'Card.stories.tsx'], write: async () => { throw new Error('reached the files step') } }
const order: Order = {
  key: 'key', project: '', stories: ['Card.stories.tsx'], build: { command: 'false', output: 'out' },
  scripts: false, checkouts: [], head: side, base: side, signal: new AbortController().signal, say() {}
}

test('one contender holds the cache while the stale run is being recovered', {}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-screen-lock-'))
  const cache = join(dir, 'cache')
  const run = join(cache, 'run')
  const env = { HOME: process.env.HOME, PATH: process.env.PATH }
  try {
    await mkdir(run, { recursive: true })
    const old = new Date(1000)
    await utimes(run, old, old)
    const chrome = join(dir, 'Applications/Chromium.app/Contents/MacOS')
    await mkdir(chrome, { recursive: true })
    await writeFile(join(chrome, 'Chromium'), '', { mode: 0o700 })
    await writeFile(join(dir, 'chromium'), '', { mode: 0o700 })
    Object.assign(process.env, { HOME: dir, PATH: `${dir}:${env.PATH}` })
    const contenders = await Promise.all([1, 2, 3].map(() => lockScreens(cache)))
    try {
      assert.equal(contenders.filter(Boolean).length, 1)
      await tidy(cache)
      await assert.rejects(make(order, cache), (e: unknown) => e instanceof MakeError && e.why === 'busy')
      assert.deepEqual((await readdir(cache)).sort(), ['made', 'run'])
    } finally {
      for (const lock of contenders) await lock?.close()
    }
    await tidy(cache)
    assert.deepEqual(await readdir(cache), ['made'])
  } finally {
    Object.assign(process.env, env)
    await rm(dir, { recursive: true, force: true })
  }
})

test('a make waits for the startup cleanup to remove a stale run', {}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-screen-start-'))
  const run = join(dir, 'run')
  try {
    await mkdir(run)
    const old = new Date(1000)
    await utimes(run, old, old)
    const cleanup = tidy(dir)
    try {
      await assert.rejects(make({
        ...order,
        get avoid(): never {
          assert.equal(existsSync(run), false)
          throw new Error('reached Make after cleanup')
        }
      }, dir), /reached Make after cleanup/)
    } finally {
      await cleanup
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('an interrupted replacement leaves both previous pictures readable', {}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-screen-publish-'))
  const at = join(dir, 'made', 'key')
  const fresh = join(dir, 'run', 'made')
  const initial = { path: 'Card.stories.tsx', name: 'Old', base: '0.base.png', head: '0.head.png' }
  const stage = async () => {
    await writeFile(join(fresh, '0.base.png'), 'new before')
    await writeFile(join(fresh, '0.head.png'), 'new after')
    return [{ ...initial, name: 'New' }]
  }
  const read = async () => {
    const [shot] = await made('key', dir) ?? []
    return [shot?.name, ...await Promise.all([shot?.base, shot?.head].map(async (name) => name && (await pictureBytes('key', name, dir))?.toString()))]
  }
  try {
    await mkdir(at, { recursive: true })
    await mkdir(fresh, { recursive: true })
    await writeFile(join(at, '0.base.png'), 'old before')
    await writeFile(join(at, '0.head.png'), 'old after')
    await writeFile(join(at, 'made.json'), JSON.stringify([initial]))
    const next = await stage()
    const { rename } = fs
    const interrupted = mock.method(fs, 'rename', async (from: string, to: string) => {
      if (to === at || to === join(at, 'made.json')) throw new Error('stopped before publishing')
      await rename(from, to)
    })
    try {
      await assert.rejects(publishScreens(fresh, at, next, new AbortController().signal), /stopped before publishing/)
    } finally {
      interrupted.mock.restore()
    }
    assert.deepEqual(await read(), ['Old', 'old before', 'old after'])
    assert.equal((await pictureBytes('key', '1.head.png', dir))?.toString(), 'new after')

    await publishScreens(fresh, at, await stage(), new AbortController().signal)
    assert.deepEqual(await read(), ['New', 'new before', 'new after'])
    assert.deepEqual((await readdir(at)).sort(), ['1.base.png', '1.head.png', 'made.json'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
