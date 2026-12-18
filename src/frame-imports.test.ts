// The editor runs in a frame with no Node: a value import of a module that (transitively) imports
// `node:*` leaves the editor blank. `import type` is erased, so only value imports are followed.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { assert, test } from 'orca/testing'

const root = resolve(new URL('../', import.meta.url).pathname)
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : []
  })
const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}
const isFile = (p: string) => {
  try {
    return statSync(p).isFile()
  } catch {
    return false
  }
}
const valueImports = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/^import (?!type )[^'"]*from '([^']+)'/gm)].map((m) => m[1])

test('nothing the editor loads imports node:*', () => {
  const seen = new Set<string>()
  const bad: string[] = []
  const walk = (file: string, via: string[]) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const spec of valueImports(file)) {
      if (spec.startsWith('node:')) bad.push([...via, file].map((f) => f.slice(root.length + 1)).join(' → ') + ` → ${spec}`)
      else if (spec.startsWith('.') && !/\.\w+$/.test(spec)) {
        const p = resolve(dirname(file), spec)
        walk(isDir(p) && !isFile(p + '.ts') ? join(p, 'index.ts') : p + '.ts', [...via, file])
      }
    }
  }
  for (const f of files(join(root, 'editor'))) walk(f, [])
  assert.deepEqual(bad, [])
})
