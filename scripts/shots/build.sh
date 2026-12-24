#!/bin/sh
# Dev only: bundles the real editor into .shots/main.js (gitignored; $SHOTS_DIR when set) for the CDP harness in this folder.
set -e
cd "$(dirname "$0")/../.."
npx -y esbuild@0.28.2 editor/main.ts --bundle --format=esm --jsx=automatic --external:../vendor/mermaid/mermaid.js --outfile="${SHOTS_DIR:-.shots}/main.js" --log-level=error "$@"
