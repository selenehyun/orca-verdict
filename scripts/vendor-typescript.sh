#!/bin/sh
# Rebuild vendor/typescript: the TypeScript service (src/symbols-thread.mjs) and the declarations of the language itself.
# usage: scripts/vendor-typescript.sh  (needs npm and network)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm install --silent --no-save typescript@5.9.3 esbuild@0.28.2 >/dev/null
lib=node_modules/typescript/lib
mkdir out
npx esbuild "$lib/typescript.js" --bundle --platform=node --format=cjs --minify --legal-comments=none --log-level=error --outfile=out/typescript.cjs
# Only what the service names (esnext and dom), with what those reference.
node --input-type=module - "$lib" <<'JS'
import { copyFileSync, readFileSync } from 'node:fs'
const lib = process.argv[2]
const todo = ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts']
for (const name of todo) {
  copyFileSync(`${lib}/${name}`, `out/${name}`)
  for (const [, next] of readFileSync(`${lib}/${name}`, 'utf8').matchAll(/<reference lib="([^"]+)"/g)) if (!todo.includes(`lib.${next}.d.ts`)) todo.push(`lib.${next}.d.ts`)
}
JS
cp node_modules/typescript/LICENSE.txt out/LICENSE
cp node_modules/typescript/ThirdPartyNoticeText.txt out/ThirdPartyNotices.txt
rm -rf "$here/vendor/typescript"
mkdir -p "$here/vendor/typescript"
cp out/* "$here/vendor/typescript/"
