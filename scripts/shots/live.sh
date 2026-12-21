#!/bin/sh
# Dev only: bundles scripts/shots/live.ts (the worker's real gh.* requests) and runs it with the given arguments.
set -e
cd "$(dirname "$0")/../.."
npx -y esbuild@0.28.2 scripts/shots/live.ts --bundle --platform=node --format=esm --external:orca/* --outfile="${SHOTS_DIR:-.shots}/live.mjs" --log-level=error
exec node "${SHOTS_DIR:-.shots}/live.mjs" "$@"
