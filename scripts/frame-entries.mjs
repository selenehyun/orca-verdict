// Orca serves a frame's entry (a custom editor's, or a panel's that is not components) as the frame's HTML page, and as a
// module only to that page's own script tag: a module that imports the entry gets HTML, and the frame stays blank.
// A custom editor's entry is a page here, for its import map: Orca compiles JSX to orca/jsx-runtime, which only that map finds.
// That page also names every module of its script (`modulepreload`), so that all are fetched at once: without it the
// browser finds them a level of imports at a time. `--write` puts the list in the page.
// Fails on an unshipped entry, script or JSX runtime, a module that imports an entry, or an old list. Run from check.sh.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'

const { contributes: c } = JSON.parse(readFileSync('orca-plugin.json', 'utf8'))
const editors = (c.customEditors ?? []).map((e) => e.entry)
const entries = [...editors, ...(c.panels ?? []).filter((p) => p.ui !== 'components').map((p) => p.entry)]
const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0'))
const out = mkdtempSync(join(tmpdir(), 'frame-entries-'))
try {
  const shipped = (file) => tracked.has(file) && statSync(file, { throwIfNoEntry: false })?.isFile()
  for (const entry of entries) {
    if (!shipped(entry)) throw new Error(`${entry}: frame entry must be a tracked file`)
    let script = entry
    if (entry.endsWith('.html')) {
      if (!editors.includes(entry)) continue
      const html = readFileSync(entry, 'utf8')
      const from = (path) => posix.join(posix.dirname(entry), path ?? '')
      script = from(/<script type="module" src="([^"]+)"/.exec(html)?.[1])
      const jsx = from(JSON.parse(/<script type="importmap">([^<]+)</.exec(html)?.[1] ?? '{}').imports?.['orca/jsx-runtime'])
      if (!shipped(jsx) || !/\bjsx, jsxs\b/.test(readFileSync(jsx, 'utf8'))) throw new Error(`${entry}: its import map must point orca/jsx-runtime to a shipped JSX runtime`)
    }
    if (!shipped(script) || !/\.(?:ts|tsx|mts|jsx)$/.test(script) || /\.d\.(?:ts|mts)$/.test(script)) {
      throw new Error(`${entry}: frame entry must load source that Orca transpiles to a JavaScript module`)
    }
    // esbuild drops type-only imports as Orca's transpiler does, so the metafile lists what the frame requests.
    execFileSync('npx', ['-y', 'esbuild@0.28.2', script, '--bundle', '--format=esm', '--jsx=automatic', '--external:../vendor/mermaid/mermaid.js', `--outfile=${join(out, 'out.js')}`, `--metafile=${join(out, 'meta.json')}`, '--log-level=error'], { stdio: 'inherit' })
    const { inputs } = JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8'))
    // Keep the standalone Markdown parser out of cycles through review data.
    const lexer = 'vendor/marked/marked.js'
    const markdown = inputs['src/markdown.ts']
    if (markdown && (markdown.imports.length !== 1 || markdown.imports[0].path !== lexer || inputs[lexer]?.imports.length !== 0)) {
      throw new Error('src/markdown.ts may only import the standalone vendored lexer')
    }
    if (entry.endsWith('.html')) {
      const html = readFileSync(entry, 'utf8')
      const links = Object.keys(inputs).sort().map((file) => `<link rel="modulepreload" href="${posix.relative(posix.dirname(entry), file).replace(/^(?!\.)/, './')}">\n`).join('')
      const next = html.replace(/(?:<link rel="modulepreload" [^\n]*\n)*(?=<div id="root">)/, links)
      if (process.argv[2] === '--write') writeFileSync(entry, next)
      else if (next !== html) throw new Error(`${entry}: its modulepreload list is not what ${script} loads: run node scripts/frame-entries.mjs --write`)
    }
    for (const [file, { imports }] of Object.entries(inputs)) {
      const imported = imports.find((i) => entries.includes(i.path))
      if (imported) throw new Error(`${file} imports ${imported.path}, a frame entry: Orca answers it with the frame's HTML page`)
    }
  }
} finally {
  rmSync(out, { recursive: true, force: true })
}
