#!/bin/sh
# Dev only: bundles the real editor into .shots/main.js (gitignored; $SHOTS_DIR when set) for the CDP harness in this folder.
# ENTRY: another file to bundle in its place (parts.sh).
set -e
cd "$(dirname "$0")/../.."
npx -y rolldown@1.6.0 -c scripts/shots/rolldown.config.mjs --log-level warn
