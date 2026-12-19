#!/bin/sh
# Dev only: the editor's waits and host failures into .shots/<prefix>*.png (e.g. sh scripts/shots/waits.sh before-).
cd "$(dirname "$0")"
p=${1:-shot-}
# run <filter> <env...> -- <real.mjs args>: node's own status, not grep's, decides failure (as in shots.sh).
failed=0
run() { f=$1; shift; out=$(env PREFIX="$p" "$@" 2>&1); st=$?; printf '%s\n' "$out" | grep -v Warning | grep -i "$f"; [ $st = 0 ] || { printf "%s\n" "$out" | tail -5; echo "FAIL $*"; failed=1; }; }
run "shot\|EXC\|rror\|note" GH=remote node real.mjs quiet sandbox-pr1.orcareview unified gh waits
run "shot\|EXC\|rror\|head\|alerts\|screen" NOHUNKS=fail node real.mjs quiet sample.orcareview unified gh diff
run "shot\|EXC\|rror\|head\|alerts\|screen" NOHUNKS=norepo node real.mjs quiet sample.orcareview unified gh norepo
run "shot\|EXC\|rror\|dialog\|decided\|check" node real.mjs quiet sample.orcareview unified gh handoff
exit $failed
