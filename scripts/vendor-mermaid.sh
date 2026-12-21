#!/bin/sh
# Rebuild the independently loaded Mermaid module from a scratch npm install.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm install --prefix "$tmp" --no-save mermaid@11.17.2 esbuild@0.28.2
node --input-type=module <<'JS'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = 'node_modules/mermaid/dist'
const chunks = join(dist, 'chunks/mermaid.core')
const patch = (file, pattern, replacement) => {
  const source = readFileSync(file, 'utf8')
  if (!pattern.test(source)) throw new Error(`Unexpected Mermaid distribution: ${file}`)
  writeFileSync(file, source.replace(pattern, replacement))
}
const chunkWith = (marker) => {
  const files = readdirSync(chunks).filter((name) => name.startsWith('chunk-') && name.endsWith('.mjs'))
    .map((name) => join(chunks, name)).filter((file) => readFileSync(file, 'utf8').includes(marker))
  if (files.length !== 1) throw new Error(`Expected one Mermaid chunk with ${marker}`)
  return files[0]
}

// Keep Mermaid's own detectors and default flowchart layout. Use its built-in tiny math fallback.
patch(join(dist, 'mermaid.core.mjs'), /  if \(true\) \{\n    registerLazyLoadedDiagrams\([^\n]+\);\n  \}\n  registerLazyLoadedDiagrams\(\n[\s\S]*?\n  \);/,
  '  registerLazyLoadedDiagrams(sequenceDetector_default, flowDetector_v2_default, flowDetector_default);')
patch(chunkWith('var registerDefaultLayoutLoaders ='), /(      name: "dagre",\n[^\n]+\n    \}),\n[\s\S]*?(?=\n  \]\);)/, '$1')
patch(chunkWith('var renderKatexUnsanitized ='), /if \(true\) \{(?=\n    const \{ default: katex \} = await import\("katex"\);)/, 'if (false) {')
JS
node_modules/.bin/esbuild node_modules/mermaid/dist/mermaid.core.mjs --bundle --format=esm --minify --legal-comments=linked --outfile=out/mermaid.js
cp node_modules/mermaid/LICENSE out/LICENSE
cp out/* "$here/vendor/mermaid/"
