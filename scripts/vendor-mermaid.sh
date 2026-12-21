#!/bin/sh
# Rebuild the independently loaded Mermaid module from a scratch npm install.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm install --no-save mermaid@11.17.2 esbuild@0.28.2
node_modules/.bin/esbuild node_modules/mermaid/dist/mermaid.esm.mjs --bundle --format=esm --minify --legal-comments=linked --outfile=out/mermaid.js
cp node_modules/mermaid/LICENSE out/LICENSE
cp out/* "$here/vendor/mermaid/"
