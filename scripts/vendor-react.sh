#!/bin/sh
# Rebuild vendor/react from npm in a scratch dir (node_modules never enters the plugin). Pinned to the React that Orca uses.
# usage: scripts/vendor-react.sh  (needs npm and network)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm i --silent --no-save react@19.3.1 react-dom@19.3.1 @types/react@19.3.4 esbuild@0.28.2 >/dev/null
# React is CommonJS: name its exports, so that ES modules can import them one by one.
{
  node -p '`import React from "react"\nexport default React\nexport const { ${Object.keys(require("react")).filter((name) => !name.startsWith("__")).join(", ")} } = React`'
  echo 'export { jsx, jsxs } from "react/jsx-runtime"'
  echo 'export { createPortal, flushSync } from "react-dom"'
  echo 'export { createRoot } from "react-dom/client"'
} > entry.js
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=none --define:process.env.NODE_ENV='"production"' --outfile=out/react.js
# One bundle, so there is one React; the npm names keep their own files and types.
echo 'export { Fragment, jsx, jsxs } from "./react.js"' > out/jsx-runtime.js
echo 'export { createPortal, createRoot, flushSync } from "./react.js"' > out/react-dom.js
types=node_modules/@types/react
sed 's/from "csstype"/from ".\/csstype"/' "$types/index.d.ts" > out/react.d.ts
sed 's/from "\.\/"/from ".\/react"/' "$types/jsx-runtime.d.ts" > out/jsx-runtime.d.ts
cp "$types/global.d.ts" out/
{ cat node_modules/react/LICENSE; printf '\n%s\n\n' '--- react.d.ts, jsx-runtime.d.ts and global.d.ts: @types/react ---'; cat "$types/LICENSE"; } > out/LICENSE
# Every part is built: only now does the old copy go. csstype.d.ts and react-dom.d.ts are hand-written, kept.
mkdir -p "$here/vendor/react"
rm -f "$here"/vendor/react/*.js
cp out/* "$here/vendor/react/"
