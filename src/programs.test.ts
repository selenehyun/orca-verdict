import { assert, test } from 'orca/testing'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findPrograms } from './git'
import { ghExec } from './github'

const WINDOWS = process.platform === 'win32'

test('program lookup leaves out checkout folders and links to them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'verdict-programs-'))
  try {
    const checkout = join(root, 'review')
    const bin = join(checkout, 'bin')
    const preferred = join(root, 'review-tools')
    const alias = join(root, 'alias')
    await Promise.all([mkdir(bin, { recursive: true }), mkdir(preferred)])
    await writeFile(join(checkout, '.git'), 'gitdir: elsewhere\n')
    const name = WINDOWS ? 'example.exe' : 'example'
    const external = join(preferred, name)
    await writeFile(external, '', { mode: 0o755 })
    const path = [bin, alias, preferred].join(WINDOWS ? ';' : ':')
    if (WINDOWS) {
      await writeFile(join(bin, name), '')
    } else {
      // The PATH folder itself is in the checkout, even when the program links out.
      await symlink(external, join(bin, name))
      await symlink(bin, alias)
    }
    assert.deepEqual(findPrograms('example', path, [], [bin]), [external])
    if (WINDOWS) return
    await rm(join(bin, name))
    await writeFile(join(bin, name), '', { mode: 0o755 })
    await symlink(join(bin, name), join(preferred, 'linked'))
    assert.deepEqual(findPrograms('linked', preferred, [], [checkout]), [])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a kept GitHub command uses the next outside program when a checkout is added', async () => {
  if (WINDOWS) return
  const root = await mkdtemp(join(tmpdir(), 'verdict-gh-'))
  const original = process.env.PATH
  try {
    const checkout = join(root, 'review')
    const bin = join(checkout, 'bin')
    const preferred = join(root, 'outside')
    await Promise.all([mkdir(bin, { recursive: true }), mkdir(preferred)])
    await writeFile(join(bin, 'gh'), '#!/bin/sh\nprintf first', { mode: 0o755 })
    await writeFile(join(preferred, 'gh'), '#!/bin/sh\nprintf second', { mode: 0o755 })
    process.env.PATH = [bin, preferred].join(':')
    const checkouts: string[] = []
    const gh = ghExec(checkouts)
    assert.equal((await gh([])).stdout, 'first')
    checkouts.push(checkout)
    assert.equal((await gh([])).stdout, 'second')
  } finally {
    if (original === undefined) delete process.env.PATH
    else process.env.PATH = original
    await rm(root, { recursive: true, force: true })
  }
})
