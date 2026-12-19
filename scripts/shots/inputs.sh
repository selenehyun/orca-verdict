#!/bin/sh
# Dev only: every text input and textarea, dark and light, into .shots/<prefix><theme>-<scene>-*.png.
cd "$(dirname "$0")"
p=${1:-inputs-}
failed=0
for t in dark light; do
  # node's own status, not grep's, decides failure (as in shots.sh).
  one() { out=$(PREFIX="$p$t-" GH=$1 THEME=$t LOCAL=$2 node real.mjs quiet "$3" unified gh "$4" 2>&1); st=$?; printf '%s\n' "$out" | grep -i "^shot\|EXC\|^Error"; [ $st = 0 ] || { printf "%s\n" "$out" | tail -5; echo "FAIL $t-$4"; failed=1; }; }
  one remote two open-pr.orcareview dialog
  one remote '' sandbox-pr1.orcareview files
  one remote '' sandbox-pr1.orcareview comment
  one remote '' sandbox-pr1.orcareview filecomment
  one remote '' sandbox-pr1.orcareview agent
  one remote '' sandbox-pr1.orcareview submit
  one remote '' sandbox-pr1.orcareview ask
  one '' '' sample.orcareview inputs
done
exit $failed
