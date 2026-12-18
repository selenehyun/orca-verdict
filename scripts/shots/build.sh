#!/bin/sh
# Dev only: bundles the real editor into .shots/main.js (gitignored) for the CDP harness in this folder.
set -e
cd "$(dirname "$0")/../.."
npx -y esbuild@0.28.2 editor/main.ts --bundle --format=esm --outfile=.shots/main.js --log-level=error
