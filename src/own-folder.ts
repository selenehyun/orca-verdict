// The person's temporary folder, checked before a build of a stranger's code gets a folder in it.
import { lstat, realpath } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, relative } from 'node:path'

/** Its real path. Throws when it is not a real folder of this user outside the home folder. */
export async function ownTemp(path = tmpdir()) {
  if (!isAbsolute(path)) throw new Error(`the temporary folder is not an absolute path: ${path}`)
  path = path.replace(/(?:\/\.?)+$/, '') || '/' // `link/` and `link/.` would show lstat the folder behind the link
  const real = await realpath(path)
  const s = await lstat(path)
  if (!s.isDirectory() || s.uid !== process.getuid?.()) throw new Error(`the temporary folder is not a folder of this user: ${path}`)
  if (!`${relative(await realpath(homedir()), real)}/`.startsWith('../')) throw new Error(`the temporary folder is inside the home folder: ${path}`)
  return real
}
