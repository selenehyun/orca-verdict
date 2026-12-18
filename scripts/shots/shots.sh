#!/bin/sh
# Dev only: every GitHub surface into .shots/, named <prefix><scene>-*.png (e.g. sh scripts/shots/shots.sh before-).
cd "$(dirname "$0")"
p=${1:-shot-}
# run <name prefix> <file> <scene> [width] [theme]; arguments, not VAR=x run (sh may keep those set afterwards).
run() { PREFIX="$p$1" GH=${GH:-remote} W=${4:-${W:-1400}} THEME=${5:-${THEME:-dark}} node real.mjs quiet "$2" unified gh "$3" 2>&1 | grep -v Warning | grep -i "shot\|EXC\|rror\|no \|AUDIT" ; }
for s in files apart comment submit agent resolve; do run "" sandbox-pr1.orcareview $s; done
run "" sandbox-pr1-finding.orcareview finding
run "narrow-" sandbox-pr1.orcareview files 760
run "narrow-" sandbox-pr1-finding.orcareview finding 760
run "light-" sandbox-pr1.orcareview files 1400 light
run "light-" sandbox-pr1-finding.orcareview finding 1400 light
