import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import { join } from 'node:path'
import type { MadeScreen } from './protocol'

const O_EXLOCK = 0x20 // Darwin's flag is not exposed by Node.

/** Lock the existing cache directory itself, so a crash releases the lock without changing any path. */
export async function lockScreens(dir: string) {
  const mac = process.platform === 'darwin'
  // Darwin's O_EXLOCK acquires flock as part of open. Linux locks the same open descriptor through flock(1).
  const file = await fs.open(dir, mac ? constants.O_RDONLY | constants.O_NONBLOCK | O_EXLOCK : constants.O_RDONLY).catch((e: { code?: string }) => {
    if (e.code !== 'ENOENT' && e.code !== 'EAGAIN') throw e
  })
  if (!file || mac) return file
  try {
    const child = spawn('/usr/bin/flock', ['-n', '-E', '75', '3'], { stdio: ['ignore', 'ignore', 'ignore', file.fd] })
    const code = await new Promise<number | null>((done, fail) => {
      child.on('exit', done)
      child.once('error', (error: Error & { code?: string }) => {
        if (error.code === 'ENOENT' || error.code === 'EACCES' || error.code === 'ENOEXEC') done(null)
        else fail(error)
      })
    })
    // Without compatible flock(1), the run directory still provides the original lock.
    if (code !== 75) return file
  } catch (error) {
    await file.close()
    throw error
  }
  await file.close()
}

/** Publish the manifest last. Until then every name in the previous manifest still points to its old image. */
export async function publishScreens(fresh: string, at: string, shots: MadeScreen[], signal: AbortSignal) {
  const destination = await fs.lstat(at).catch((e: { code?: string }) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (destination && !destination.isDirectory()) throw new Error('Expected an image cache directory')
  const manifest = join(fresh, 'made.json')
  if (!destination) {
    await fs.writeFile(manifest, JSON.stringify(shots))
    signal.throwIfAborted()
    return fs.rename(fresh, at)
  }
  const old = await fs.readFile(join(at, 'made.json'), 'utf8').then((x) => JSON.parse(x) as MadeScreen[], (e: { code?: string }) => {
    if (e.code !== 'ENOENT') throw e
    return []
  })
  const names = (items: MadeScreen[]) => items.flatMap(({ base, head }) => [base, head])
  const previous = new Set(names(old))
  let index = 0
  // The existing names admit three digits. Each run keeps at most 60 indices.
  for (const shot of shots) {
    while (previous.has(`${index}.base.png`) || previous.has(`${index}.head.png`)) index++
    for (const side of ['base', 'head'] as const) if (shot[side]) {
      const name = `${index}.${side}.png`
      await fs.rename(join(fresh, shot[side]), join(at, name))
      shot[side] = name
    }
    index++
  }
  await fs.writeFile(manifest, JSON.stringify(shots))
  signal.throwIfAborted()
  await fs.rename(manifest, join(at, 'made.json'))
  const keep = new Set(names(shots))
  for (const name of await fs.readdir(at).catch(() => [])) {
    if (/^\d{1,3}\.(base|head)\.png$/.test(name) && !keep.has(name)) await fs.rm(join(at, name), { force: true }).catch(() => undefined)
  }
}
