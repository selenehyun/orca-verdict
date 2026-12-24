// `orca plugin validate` must find nothing in any file the entries load: a warning (e.g. the editor reaching a worker-only host
// call such as terminal.sendText) is how a frame-breaking import shows first. scripts/validate.mjs runs it, in groups because
// of its limits.
import { execFile } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'

const root = resolve(new URL('../', import.meta.url).pathname)

/** What the script reports; throws when it did not come to an end by itself. */
const validate = (folder: string, timeout = 240_000) => promisify(execFile)('node', [join(root, 'scripts/validate.mjs'), folder], { timeout }).then(() => '', (e: { code?: unknown; stderr: string }) => {
  if (e.code !== 1) throw e
  return e.stderr.trim()
})

test('orca plugin validate reports no errors and no warnings in any file the entries load', async () => {
  assert.equal(await validate(root), '')
})

test('a script that is stopped is no pass', async () => {
  await assert.rejects(validate(root, 1))
})

test('past the files one validate reads, a wrong host call and an import it cannot follow are found', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-many-files-'))
  const put = (file: string, text: string) => writeFileSync(join(folder, file), text)
  try {
    const files = Array.from({ length: 80 }, (_, i) => `f${i}.tsx`)
    const manifest = (entry: string) => put('orca-plugin.json', JSON.stringify({
      manifestVersion: 2, id: 'many-files', name: 'Many files', version: '1.0.0', engines: { orca: '>=1.4.276' }, pluginApi: 1, execution: 'sandboxed-ui', capabilities: [],
      contributes: { customEditors: [{ id: 'many', title: 'Many', extensions: ['.manyfiles'], entry, frame: 'isolated' }] }
    }))
    manifest('main.ts')
    // One after another, so the last one is past the limit.
    ;['main.ts', ...files].forEach((f, i) => put(f, files[i] ? `import './${files[i]}'` : ''))
    assert.equal(await validate(folder), '')
    put('wrong.tsx', "void orca.host.call('terminal.sendText')")
    for (const line of [
      "import /* late */ './wrong'", "void import(/* late */ './wrong')",
      "const r = /`/g; void import('./wrong')", "const r = /[/*]/g; void import('./wrong')", "const a = <p>a ` b</p>; void import('./wrong')",
      "void import('./wrong' as string)"
    ]) {
      put('f79.tsx', line)
      assert.match(await validate(folder), /wrong\.tsx: calls host method "terminal\.sendText" from custom editors, which cannot call it/)
    }
    put('page.html', '<!-- All starts in the <script> below. --><script type="module" src="./main.ts"></script>')
    manifest('page.html')
    assert.match(await validate(folder), /wrong\.tsx: calls host method/)
    put('wrong.tsx', "import { a } from './folder'")
    assert.match(await validate(folder), /wrong\.tsx: imports \.\/folder, which validate cannot follow/)
  } finally {
    await rm(folder, { recursive: true })
  }
})
