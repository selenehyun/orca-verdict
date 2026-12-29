#!/bin/sh
# Rebuild vendor/monaco from monaco-editor in a scratch npm dir (node_modules never enters the plugin).
# usage: scripts/vendor-monaco.sh  (needs npm and network)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
cp "$here/scripts/monaco-entry.js" "$tmp/entry.js"
cd "$tmp"
npm i --silent --no-save monaco-editor@0.55.1 esbuild@0.28.2 >/dev/null
# Verdict can fit the outer scroll track in the same draw as a thread collapse.
patch -s -d node_modules/monaco-editor -p1 < "$here/scripts/monaco-view-zones.patch"
new="$tmp/out"
# Keep Monaco's icon layout but omit the TTF, which the community catalog rejects.
codicons=node_modules/monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css
sed '/^@font-face {/,/^}/d; s/16px\/1 codicon/16px\/1 sans-serif/' "$codicons" > codicon.css
mv codicon.css "$codicons"
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=none --outfile="$new/monaco.js"
cat "$here/scripts/monaco-icons.css" >> "$new/monaco.css"
npx esbuild node_modules/monaco-editor/esm/vs/editor/editor.worker.js --bundle --format=esm --minify --legal-comments=none --outfile="$new/editor.worker.js"
cp node_modules/monaco-editor/LICENSE "$new/LICENSE"
# Every part is built: only now does the old bundle go (set -e ends a failed build before this).
out="$here/vendor/monaco"
mkdir -p "$out"
rm -f "$out"/*.js "$out"/*.css "$out"/*.ttf  # monaco.d.ts is hand-written, kept
cp "$new"/* "$out"/
rm -rf "$tmp"
