#!/bin/sh
# Dev only: alignment probe and 2x row shots into .shots/, prefix e.g. align-before; dark/light x 1400/760.
cd "$(dirname "$0")"
p=${1:-align-x}
for t in dark light; do for w in 1400 760; do
  THEME=$t W=$w DSF=2 ZOOM=1 PREFIX="$p-$t-$w-" GH=remote node real.mjs quiet sandbox-pr1.orcareview unified gh align 2>&1 | grep -E 'ALIGN|EXC|rror' | sed "s/^ALIGN/$t $w/"
done; done
