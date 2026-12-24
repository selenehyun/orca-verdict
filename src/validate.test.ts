// `orca plugin validate` must stay at 0 warnings: a warning there (e.g. the editor reaching a
// worker-only host call such as terminal.sendText) is how a frame-breaking import shows first.
// It reads only files an import names (and at most 64): a folder import hides the whole folder.
import { execFile } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'

const root = resolve(new URL('../', import.meta.url).pathname)

test('orca plugin validate reports no errors and no warnings', async () => {
  const orca = process.env.ORCA_CLI_COMMAND || 'orca'
  const { stdout } = await promisify(execFile)(orca, ['plugin', 'validate', root, '--json'], { timeout: 60_000 })
  const r = JSON.parse(stdout).result
  assert.deepEqual({ valid: r.valid, errors: r.errors ?? [], warnings: r.warnings ?? [] }, { valid: true, errors: [], warnings: [] })
})

test('no import names a folder: validate cannot follow one, so its files go unchecked', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.(?:m?ts|tsx)$/.test(n) && !n.endsWith('.d.ts') ? [join(dir, n)] : []))
  const is = (p: string, kind: 'isDirectory' | 'isFile') => {
    try {
      return statSync(p)[kind]()
    } catch {
      return false
    }
  }
  const folders = ['src', 'editor', 'mcp'].flatMap((d) => files(join(root, d))).flatMap((f) =>
    [...readFileSync(f, 'utf8').matchAll(/\bfrom\s*'(\.{1,2}\/[^']+)'/g)]
      .map((m) => resolve(dirname(f), m[1]))
      .filter((p) => is(p, 'isDirectory') && !['.ts', '.tsx', '.mts', '.js', '.mjs'].some((x) => is(p + x, 'isFile')))
      .map((p) => `${f.slice(root.length + 1)} → ${p.slice(root.length + 1)}/ (name its index file)`)
  )
  assert.deepEqual(folders, [])
})
