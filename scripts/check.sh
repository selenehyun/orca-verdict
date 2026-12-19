#!/bin/sh
# tsc, plugin test/check/validate, a stale MCP bundle check, the README check, then smoke; stops at the first failure. Run once before pushing.
set -e
cd "$(dirname "$0")/.."
npx -p typescript tsc -p .
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
before=$(cat mcp/server.mjs mcp/tools.mjs | cksum)
sh scripts/build-mcp.sh
[ "$before" = "$(cat mcp/server.mjs mcp/tools.mjs | cksum)" ] || { echo 'mcp/*.mjs was stale: rebuilt it, commit the result' >&2; exit 1; }
node scripts/docs.mjs --check
node scripts/smoke.mjs
