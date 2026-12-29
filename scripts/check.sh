#!/bin/sh
# Run the shared CI checks, then the Orca and browser checks. GitHub runs all of it: .github/workflows/full-check.yml.
set -e
export VERDICT_SKIP_MCP_POINTER=1
cd "$(dirname "$0")/.."
sh scripts/check-ci.sh
# Not vendor/: it starts no Chrome, and its minified lines took this grep 12 minutes on some GitHub runners.
# shortcut: this line-based check catches literal executable names and headless flags; use the launcher for indirect commands too.
chrome=$(git grep -nIiE \
  -e '/Contents/MacOS/Google Chrome|--headless' \
  -e "(^|[;&|])[[:space:]]*(exec[[:space:]]+)?[\"']?([^[:space:]]*/)?(google-chrome(-stable)?|chromium(-browser)?|chrome(\.exe)?)[\"']?([[:space:]]|$)" \
  -e "(spawn|exec(File)?)(Sync)?[[:space:]]*\([[:space:]]*((process\.env\.)?CHROME([^[:alnum:]_]|$)|[\"']([^'\" ]*/)?(google-chrome(-stable)?|chromium(-browser)?|chrome(\.exe)?)[\"'])" \
  -e '\$\{?CHROME\}?"?[[:space:]]+-' \
  -- . ':!vendor' ':!scripts/check.sh' ':!scripts/shots/chrome.sh') || [ "$?" -eq 1 ]
if printf '%s\n' "$chrome" | grep -vE "(^$|chrome\.sh|--use-mock-keychain([[:space:]\"']|$))"; then
  echo 'Launch Chrome through scripts/shots/chrome.sh or pass --use-mock-keychain.' >&2
  exit 1
fi
npx -y -p typescript@7.1.2 tsc -p .
(
  test_home=$(mktemp -d)
  trap 'rm -rf "$test_home"' EXIT
  # Shared-server binaries need trusted ancestors; Linux /tmp is writable by everyone.
  export VERDICT_TEST_ROOT="$HOME"
  export HOME="$test_home" USERPROFILE="$test_home"
  unset VERDICT_SKIP_MCP_POINTER
  mkdir "$test_home/.verdict"
  printf '%s\n' 'installed-server' > "$test_home/.verdict/mcp-server"
  orca plugin test . --json
  [ "$(cat "$test_home/.verdict/mcp-server")" = 'installed-server' ] || {
    echo 'The plugin tests overwrote the installed MCP pointer.' >&2
    exit 1
  }
)
orca plugin check . --json
# A frame entry that is missing, or that a module imports (Orca answers that import with HTML: a blank editor); check does not say so.
node scripts/frame-entries.mjs
node scripts/dev.mjs
node scripts/validate.mjs .dev-plugin
node scripts/validate.mjs
# Reads HEAD's files as an install does, so commit first: file names, name collisions, the 2,000-file and 50 MiB limits.
orca plugin release-entry . --json
# The workflow runs the scenes in shards beside this script.
if [ "${1:-}" != --skip-scenes ]; then
  SCENES= node scripts/shots/scenes.mjs # every scene, whatever the shell has exported
fi
for theme in dark light; do
  THEME="$theme" node scripts/flow.mjs --question-progress
done
node scripts/smoke.mjs --dev
