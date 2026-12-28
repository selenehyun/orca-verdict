import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { ownTemp } from './own-folder'

test('the temporary folder must be a real folder of this user outside the home folder', async () => {
  if (process.platform === 'win32') return
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'verdict-own-')))
  const was = { getuid: process.getuid, HOME: process.env.HOME }
  try {
    for (const d of ['temp', 'home/temp', 'home-2/deep']) await mkdir(join(dir, d), { recursive: true })
    await writeFile(join(dir, 'file'), '')
    await symlink(join(dir, 'temp'), join(dir, 'link'))
    await symlink(join(dir, 'home'), join(dir, 'way'))
    await symlink(join(dir, 'home-2/deep'), join(dir, 'deep'))
    process.env.HOME = join(dir, 'home')
    assert.equal(await ownTemp(join(dir, 'temp')), join(dir, 'temp'))
    assert.equal(await ownTemp(`${dir}/temp/`), join(dir, 'temp'))
    assert.equal(await ownTemp(join(dir, 'home-2')), join(dir, 'home-2'))
    assert.equal(await ownTemp(dir), dir) // the parent of the home folder
    // `..` is the file system's to follow: from where a link leads, and never from a folder that is missing.
    assert.equal(await ownTemp(`${dir}/deep/..`), join(dir, 'home-2'))
    await assert.rejects(ownTemp(`${dir}/none/../temp`), /ENOENT/)
    for (const end of ['/', '//', '/.', '/.//']) await assert.rejects(ownTemp(`${dir}/link${end}`), /not a folder of this user/)
    for (const [odd, why] of [['temp', /not an absolute path/], [join(dir, 'none'), /ENOENT/], [join(dir, 'file'), /not a folder of this user/], [join(dir, 'link'), /not a folder of this user/],
      [join(dir, 'home'), /inside the home folder/], [join(dir, 'way/temp'), /inside the home folder/]] as const) await assert.rejects(ownTemp(odd), why)
    process.getuid = () => 4_000_000_000 // now it is another's
    await assert.rejects(ownTemp(join(dir, 'temp')), /not a folder of this user/)
  } finally {
    process.getuid = was.getuid
    process.env.HOME = was.HOME
    await rm(dir, { recursive: true, force: true })
  }
})
