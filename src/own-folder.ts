// Folders outside Verdict's own that it makes something in, or removes something from: only real ones of this user.
import { lstat, realpath } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { execProgram } from './git'

/** `path` by its real name, when it is an absolute path to a folder of this user and no link. */
export async function ownFolder(path: string) {
  if (!isAbsolute(path)) return
  const at = resolve(path) // with a slash at its end, a link would be followed
  const s = await lstat(at).catch(() => undefined)
  return s?.isDirectory() && s.uid === process.getuid?.() ? realpath(at).catch(() => undefined) : undefined
}
/** The cache folder macOS keeps for this user, outside the home folder; undefined when it names none, and elsewhere. */
export const userCache = async (signal?: AbortSignal) => (process.platform !== 'darwin' ? undefined
  : ownFolder(await new Promise<string>((done) => execProgram('/usr/bin/getconf', ['DARWIN_USER_CACHE_DIR'], { cwd: '/', timeout: 5000, signal }, (e, out) => done(e ? '' : String(out).trim())))))
