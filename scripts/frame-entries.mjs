// Orca serves a frame's entry (a custom editor's, or a panel's that is not components) as the frame's HTML page, and as a
// module only to that page's own script tag: a module that imports the entry gets HTML, and the frame stays blank.
// Fails on an unshipped or non-module entry, or a module that imports one. Run from check.sh.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { contributes: c } = JSON.parse(readFileSync('orca-plugin.json', 'utf8'))
const editors = (c.customEditors ?? []).map((e) => e.entry)
const entries = [...editors, ...(c.panels ?? []).filter((p) => p.ui !== 'components').map((p) => p.entry)]
const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0'))
const out = mkdtempSync(join(tmpdir(), 'frame-entries-'))
try {
  for (const entry of entries) {
    if (!tracked.has(entry) || !statSync(entry, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`${entry}: frame entry must be a tracked file`)
    }
    if (entry.endsWith('.html') && !editors.includes(entry)) continue
    if (!/\.(?:ts|tsx|mts|jsx)$/.test(entry) || /\.d\.(?:ts|mts)$/.test(entry)) {
      throw new Error(`${entry}: frame entry must be source that Orca transpiles to a JavaScript module`)
    }
    // esbuild drops type-only imports as Orca's transpiler does, so the metafile lists what the frame requests.
    execFileSync('npx', ['-y', 'esbuild@0.28.2', entry, '--bundle', '--format=esm', '--external:../vendor/mermaid/mermaid.js', `--outfile=${join(out, 'out.js')}`, `--metafile=${join(out, 'meta.json')}`, '--log-level=error'], { stdio: 'inherit' })
    const { inputs } = JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8'))
    // Keep the standalone Markdown parser out of cycles through review data.
    const lexer = 'vendor/marked/marked.js'
    const markdown = inputs['src/markdown.ts']
    if (markdown && (markdown.imports.length !== 1 || markdown.imports[0].path !== lexer || inputs[lexer]?.imports.length !== 0)) {
      throw new Error('src/markdown.ts may only import the standalone vendored lexer')
    }
    for (const [file, { imports }] of Object.entries(inputs)) {
      const imported = imports.find((i) => entries.includes(i.path))
      if (imported) throw new Error(`${file} imports ${imported.path}, a frame entry: Orca answers it with the frame's HTML page`)
    }
  }
} finally {
  rmSync(out, { recursive: true, force: true })
}
