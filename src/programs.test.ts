import { assert, test } from 'orca/testing'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { removeWorktree } from './handoff'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findPrograms } from './git'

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

test('the fixed Orca command uses the workspace lookup environment', async () => {
  if (WINDOWS) return
  const root = await mkdtemp(join(tmpdir(), 'verdict-orca-command-'))
  const checkout = join(root, 'review')
  const bin = join(checkout, 'bin')
  const cli = join(root, 'orca')
  const { PATH, ORCA_CLI_COMMAND } = process.env
  try {
    await mkdir(bin, { recursive: true })
    await writeFile(join(checkout, '.git'), 'gitdir: elsewhere\n')
    await writeFile(cli, `#!${process.execPath}
console.log(JSON.stringify({ ok: true, result: { supplied: process.env.PATH?.split(':').includes(${JSON.stringify(bin)}) ?? false } }))
`, { mode: 0o755 })
    process.env.PATH = [bin, PATH ?? ''].join(':')
    process.env.ORCA_CLI_COMMAND = cli
    assert.deepEqual(await removeWorktree('fixture', checkout), { supplied: false })
  } finally {
    if (PATH === undefined) delete process.env.PATH
    else process.env.PATH = PATH
    if (ORCA_CLI_COMMAND === undefined) delete process.env.ORCA_CLI_COMMAND
    else process.env.ORCA_CLI_COMMAND = ORCA_CLI_COMMAND
    await rm(root, { recursive: true, force: true })
  }
})
