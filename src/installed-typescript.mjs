// The TypeScript a project has installed, for the search's thread (src/symbols-thread.mjs). A checkout may hold anything under that
// name, so it runs only when its bytes are those of a published one, and then from the bytes that were compared, not from the file.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import Module from 'node:module'
import { join } from 'node:path'
import { SUMS } from './typescript-sums.mjs'

const MAIN = 'typescript.js'
/** A published one has 13 MB. */
const MAX_BYTES = 20_000_000

/** TypeScript and its declarations of the language, by file name; undefined where there is none, or no file as a published one has. */
export function bytesOf(folder) {
  const lib = join(folder, 'lib')
  const files = new Map()
  try {
    let sum = 0
    for (const name of [MAIN, ...readdirSync(lib).filter((n) => /^lib\..*d\.ts$/.test(n)).sort()]) {
      const at = statSync(join(lib, name))
      // Not a pipe or a device, which a read would wait for.
      if (!at.isFile() || (sum += at.size) > MAX_BYTES) return
      files.set(name, readFileSync(join(lib, name)))
    }
    return files
  } catch {} // not installed, or without this file as TypeScript 7
}

/** One sum over all of them: a changed declaration could make a type lie. */
export function sumOf(files) {
  const hash = createHash('sha256')
  for (const [name, bytes] of files) hash.update(`${name}\0${bytes.length}\0`).update(bytes)
  return hash.digest('hex')
}

/** The last one that ran: both sides of a change mostly have the same. */
let last
/** The TypeScript in that folder (`ts`) with its declarations (`lib`), or undefined for one that is not published as it is there. */
export function installed(folder) {
  const files = bytesOf(folder)
  if (!files) return
  const sum = sumOf(files)
  if (!SUMS.has(sum)) return
  if (last?.sum !== sum) {
    const module = new Module('/typescript.js')
    module.paths = [] // it finds no package
    module._compile(files.get(MAIN).toString(), '/typescript.js')
    files.delete(MAIN)
    last = { sum, ts: module.exports, lib: new Map([...files].map(([name, bytes]) => [name, bytes.toString()])) }
  }
  return last
}
