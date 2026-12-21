// Orca serves a frame's entry (a custom editor's, or a panel's that is not components) as the frame's HTML page, and as a
// module only to that page's own script tag: a module that imports the entry gets HTML, and the frame stays blank.
// Fails on a missing entry or a module that imports one. usage: node scripts/frame-entries.mjs (from check.sh)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { contributes: c } = JSON.parse(readFileSync('orca-plugin.json', 'utf8'))
const entries = [...(c.customEditors ?? []), ...(c.panels ?? []).filter((p) => p.ui !== 'components')].map((e) => e.entry)
const out = mkdtempSync(join(tmpdir(), 'frame-entries-'))
const bad = []
for (const entry of entries) {
  if (!existsSync(entry)) bad.push(`${entry}: the manifest names it as a frame entry, but there is no such file`)
  if (!existsSync(entry) || entry.endsWith('.html')) continue
  // esbuild drops type-only imports as Orca's transpiler does, so the metafile lists what the frame requests.
  execFileSync('npx', ['-y', 'esbuild@0.28.2', entry, '--bundle', '--format=esm', `--outfile=${join(out, 'out.js')}`, `--metafile=${join(out, 'meta.json')}`, '--log-level=error'], { stdio: 'inherit' })
  const { inputs } = JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8'))
  for (const [file, { imports }] of Object.entries(inputs))
    for (const i of imports) if (entries.includes(i.path)) bad.push(`${file} imports ${i.path}, a frame entry: Orca answers it with the frame's HTML page`)
}
rmSync(out, { recursive: true, force: true })
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
