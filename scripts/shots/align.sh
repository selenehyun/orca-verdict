#!/bin/sh
# Dev only: alignment probe and 2x row shots into .shots/, prefix e.g. align-before; dark/light x 1400/760.
cd "$(dirname "$0")"
p=${1:-align-x}
failed=0
for t in dark light; do for w in 1400 760; do
  # node's own status, not the filter's, decides failure (as in shots.sh).
  out=$(THEME=$t W=$w DSF=2 ZOOM=1 PREFIX="$p-$t-$w-" GH=remote node real.mjs quiet sandbox-pr1.orcareview unified gh align 2>&1); st=$?
  printf '%s\n' "$out" | grep -E 'ALIGN|EXC|rror' | sed "s/^ALIGN/$t $w/"
  [ $st = 0 ] || { printf "%s\n" "$out" | tail -5; echo "FAIL $t $w"; failed=1; }
done; done
exit $failed
