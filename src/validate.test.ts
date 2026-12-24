// `orca plugin validate` must find nothing in any file the entries load: a warning (e.g. the editor reaching a worker-only host
// call such as terminal.sendText) is how a frame-breaking import shows first. scripts/validate.mjs runs it, in groups because
// of its limits. It reads only files an import names: a folder import hides the whole folder.
import { execFile } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'

const root = resolve(new URL('../', import.meta.url).pathname)

const validate = (folder: string) => promisify(execFile)('node', [join(root, 'scripts/validate.mjs'), folder], { timeout: 120_000 }).then(() => '', (e: { stderr: string }) => e.stderr.trim())

test('orca plugin validate reports no errors and no warnings in any file the entries load', async () => {
  assert.equal(await validate(root), '')
})

test('a wrong host call past the files one validate reads is found', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-many-files-'))
  try {
    const files = Array.from({ length: 80 }, (_, i) => `f${i}.ts`)
    writeFileSync(join(folder, 'orca-plugin.json'), JSON.stringify({
      manifestVersion: 2, id: 'many-files', name: 'Many files', version: '1.0.0', engines: { orca: '>=1.4.276' }, pluginApi: 1, execution: 'sandboxed-ui', capabilities: [],
      contributes: { customEditors: [{ id: 'many', title: 'Many', extensions: ['.manyfiles'], entry: 'main.ts', frame: 'isolated' }] }
    }))
    // One after another, so the last one is past the limit.
    ;['main.ts', ...files].forEach((f, i) => writeFileSync(join(folder, f), files[i] ? `import './${files[i]}'` : ''))
    assert.equal(await validate(folder), '')
    writeFileSync(join(folder, 'f79.ts'), "void orca.host.call('terminal.sendText')")
    assert.match(await validate(folder), /f79\.ts: calls host method "terminal\.sendText" from custom editors, which cannot call it/)
  } finally {
    await rm(folder, { recursive: true })
  }
})

test('no import names a folder: validate cannot follow one, so its files go unchecked', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.m?ts$/.test(n) && !n.endsWith('.d.ts') ? [join(dir, n)] : []))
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
      .filter((p) => is(p, 'isDirectory') && !['.ts', '.mts', '.js', '.mjs'].some((x) => is(p + x, 'isFile')))
      .map((p) => `${f.slice(root.length + 1)} → ${p.slice(root.length + 1)}/ (name its index file)`)
  )
  assert.deepEqual(folders, [])
})
