import fs, { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import { assert } from 'orca/testing'
import { made, pictureBytes, tidy } from './screen-maker'
import { lockScreens, publishScreens } from './screen-store'

test('one contender holds the cache while the stale run is being recovered', { skip: process.platform !== 'darwin' && 'Darwin can take the directory lock without a helper process' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-screen-lock-'))
  const run = join(dir, 'run')
  try {
    await mkdir(run)
    const old = new Date(1000)
    await utimes(run, old, old)
    const contenders = await Promise.all([lockScreens(dir), lockScreens(dir)])
    try {
      assert.equal(contenders.filter(Boolean).length, 1)
      await tidy(dir)
      assert.deepEqual(await readdir(dir), ['run'])
    } finally {
      for (const lock of contenders) await lock?.close()
    }
    await tidy(dir)
    assert.deepEqual(await readdir(dir), [])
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
