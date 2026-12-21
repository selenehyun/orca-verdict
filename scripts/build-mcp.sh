#!/bin/sh
# Bundles the MCP server: mcp/server.mjs (the stable stdio entry Orca starts once per agent session) and
# mcp/tools.mjs (the tools, which the running server imports again whenever this file changes).
set -e
cd "$(dirname "$0")/.."
B='--bundle --platform=node --format=esm --target=node18 --legal-comments=none --external:./src/build.mjs'
npx -y esbuild@0.28.2 mcp/tools.ts $B '--banner:js=// Generated from mcp/tools.ts by esbuild (scripts/build-mcp.sh). Do not edit.' --outfile=mcp/tools.mjs.tmp --log-level=warning
mv mcp/tools.mjs.tmp mcp/tools.mjs
npx -y esbuild@0.28.2 mcp/server.ts $B '--banner:js=// Generated from mcp/server.ts by esbuild (scripts/build-mcp.sh). Do not edit.' --outfile=mcp/server.mjs --log-level=warning
