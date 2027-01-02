#!/bin/sh
# Shared by the GitHub docs check and the full check.
set -e
cd "$(dirname "$0")/.."

echo '== No symlinks or submodules =='
files=$(git ls-files -s)
if printf '%s\n' "$files" | grep -E '^1[26]0000 '; then
  echo 'A tracked symlink or submodule (above): Orca refuses the plugin, commit a real file.' >&2
  exit 1
fi

echo '== Plugin build constants =='
node scripts/check-build-values.mjs

echo '== The committed MCP bundle matches its source =='
bundle=$(mktemp -d)
trap 'rm -rf "$bundle"' EXIT
# esbuild resolves external imports relative to the output, so keep the repo layout.
mkdir "$bundle/scripts"
cp scripts/build-mcp.sh "$bundle/scripts/"
cp -R mcp src package.json tsconfig.json "$bundle/"
if [ -f .orca/types/tsconfig.json ]; then
  mkdir -p "$bundle/.orca/types"
  cp .orca/types/tsconfig.json "$bundle/.orca/types/"
fi
sh "$bundle/scripts/build-mcp.sh"
git diff --no-index --stat -- mcp "$bundle/mcp" || {
  echo 'The build changed mcp/. Run sh scripts/build-mcp.sh and commit the result.' >&2
  exit 1
}

echo '== Community catalog file policy =='
node scripts/catalog-files.mjs

if [ "${1:-}" = --skip-readme-policy ]; then
  echo '== README covers user-facing changes (checked separately for pull requests) =='
else
  echo '== README covers user-facing changes =='
  node scripts/readme-policy.mjs "${BASE_SHA:-origin/main}" "${HEAD_SHA:-HEAD}"
fi

echo '== New lines follow the style guide =='
node scripts/style-policy.mjs "${BASE_SHA:-origin/main}" "${HEAD_SHA:-HEAD}"

echo '== Texts use the words of the glossary =='
node scripts/terms-policy.mjs

echo '== README blocks, links and image descriptions =='
node scripts/docs.mjs --check
echo '== README, style, screenshot policy, tests that end processes and scene shard regression =='
node --test scripts/docs-policy.test.mjs scripts/style-policy.test.mjs scripts/terms-policy.test.mjs scripts/hosted.test.mjs scripts/dev.test.mjs scripts/shots/scenes.test.mjs scripts/shots/compare.test.mjs scripts/shots/compare-jobs.test.mjs scripts/shots/chrome.test.mjs scripts/shots/wire.test.mjs scripts/shots/agent-events.test.mjs scripts/shots/highlight-timing.test.mjs
echo '== The bundled MCP server works =='
node scripts/smoke.mjs
echo "== The search runs in Orca's Bun =="
node scripts/bun-worker.mjs
echo "== A project's own TypeScript runs only with the bytes npm has =="
node --test scripts/installed-typescript.test.mjs
