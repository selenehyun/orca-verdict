import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { ownFolder } from './own-folder'

test('only an absolute path to a real folder of this user counts', async () => {
  if (process.platform === 'win32') return
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'verdict-own-')))
  const getuid = process.getuid
  try {
    await mkdir(join(dir, 'real'))
    await writeFile(join(dir, 'file'), '')
    await symlink(join(dir, 'real'), join(dir, 'link'))
    assert.equal(await ownFolder(`${dir}/real/`), join(dir, 'real'))
    for (const odd of ['', '.', 'src', join(dir, 'none'), join(dir, 'file'), join(dir, 'link'), `${dir}/link/`]) assert.equal(await ownFolder(odd), undefined, odd)
    process.getuid = () => 4_000_000_000 // now it is another's
    assert.equal(await ownFolder(join(dir, 'real')), undefined)
  } finally {
    process.getuid = getuid
    await rm(dir, { recursive: true, force: true })
  }
})
