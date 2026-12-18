#!/bin/sh
# Dev only: bundles the real editor into .shots/main.js (gitignored) for the CDP harness in this folder.
set -e
cd "$(dirname "$0")/../.."
# START=1: with PR mode's start card mounted on top (scene `start`, scripts/shots/start-card.js).
entry=editor/main.ts; [ -n "$START" ] && entry=scripts/shots/start-card.js
npx -y esbuild@0.28.2 $entry --bundle --format=esm --outfile=.shots/main.js --log-level=error
