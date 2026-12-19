#!/bin/sh
# Every local check, in order; stops at the first failure. Run once right before pushing.
set -e
cd "$(dirname "$0")/.."
npx -p typescript tsc -p .
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
node scripts/smoke.mjs
