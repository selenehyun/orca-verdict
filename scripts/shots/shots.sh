#!/bin/sh
# Dev only: every GitHub surface into .shots/, named <prefix><scene>-*.png (e.g. sh scripts/shots/shots.sh before-).
cd "$(dirname "$0")"
p=${1:-shot-}
# run <name prefix> <file> <scene> [width] [theme]; arguments, not VAR=x run (sh may keep those set afterwards).
# The grep pipeline's status would hide a failed scene, so node's own status is kept in $failed.
failed=0
run() { out=$(PREFIX="$p$1" GH=${GH:-remote} W=${4:-1400} THEME=${5:-dark} node real.mjs quiet "$2" unified gh "$3" 2>&1); st=$?; printf '%s\n' "$out" | grep -v Warning | grep -i "shot\|EXC\|rror\|no \|AUDIT"; [ $st = 0 ] || { echo "FAIL $1$3"; failed=1; }; }
for s in files apart comment submit agent resolve; do run "" sandbox-pr1.orcareview $s; done
run "" sandbox-pr1-finding.orcareview finding
run "narrow-" sandbox-pr1.orcareview files 760
run "narrow-" sandbox-pr1-finding.orcareview finding 760
run "light-" sandbox-pr1.orcareview files 1400 light
run "light-" sandbox-pr1-finding.orcareview finding 1400 light
exit $failed
