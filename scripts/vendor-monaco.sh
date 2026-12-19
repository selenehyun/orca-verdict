#!/bin/sh
# Rebuild vendor/monaco from monaco-editor in a scratch npm dir (node_modules never enters the plugin).
# usage: scripts/vendor-monaco.sh  (needs npm and network)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
cp "$here/scripts/monaco-entry.js" "$tmp/entry.js"
cd "$tmp"
npm i --silent --no-save monaco-editor@0.55.1 esbuild@0.28.2 >/dev/null
new="$tmp/out"
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=none --loader:.ttf=file --asset-names=[name] --outfile="$new/monaco.js"
npx esbuild node_modules/monaco-editor/esm/vs/editor/editor.worker.js --bundle --format=esm --minify --legal-comments=none --outfile="$new/editor.worker.js"
cp node_modules/monaco-editor/LICENSE "$new/LICENSE"
# Every part is built: only now does the old bundle go (set -e ends a failed build before this).
out="$here/vendor/monaco"
mkdir -p "$out"
rm -f "$out"/*.js "$out"/*.css "$out"/*.ttf  # monaco.d.ts is hand-written, kept
cp "$new"/* "$out"/
rm -rf "$tmp"
