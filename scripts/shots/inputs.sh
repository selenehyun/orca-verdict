#!/bin/sh
# Dev only: every text input and textarea, dark and light, into .shots/<prefix><theme>-<scene>-*.png.
cd "$(dirname "$0")"
p=${1:-inputs-}
for t in dark light; do
  one() { PREFIX="$p$t-" GH=$1 THEME=$t LOCAL=$2 node real.mjs quiet "$3" unified gh "$4" 2>&1 | grep -i "^shot\|EXC\|^Error" ; }
  one remote two open-pr.orcareview dialog
  one remote '' sandbox-pr1.orcareview files
  one remote '' sandbox-pr1.orcareview comment
  one remote '' sandbox-pr1.orcareview filecomment
  one remote '' sandbox-pr1.orcareview agent
  one remote '' sandbox-pr1.orcareview submit
  one remote '' sandbox-pr1.orcareview ask
  one '' '' sample.orcareview inputs
done
