#!/bin/sh
# Dev only: every GitHub surface into .shots/, named <prefix><scene>-*.png (e.g. sh scripts/shots/shots.sh before-).
cd "$(dirname "$0")"
p=${1:-shot-}
run() { PREFIX="$p$1" GH=${GH:-remote} node real.mjs quiet ${2:-sandbox-pr1.orcareview} unified gh $3 2>&1 | grep -v Warning | grep -i "shot\|EXC\|rror\|no \|AUDIT" ; }
run "" sandbox-pr1.orcareview files
run "" sandbox-pr1.orcareview apart
run "" sandbox-pr1.orcareview comment
run "" sandbox-pr1.orcareview submit
run "" sandbox-pr1.orcareview agent
run "" sandbox-pr1.orcareview resolve
run "" sandbox-pr1-finding.orcareview finding
W=760 run "narrow-" sandbox-pr1.orcareview files
W=760 run "narrow-" sandbox-pr1-finding.orcareview finding
THEME=light run "light-" sandbox-pr1.orcareview files
THEME=light run "light-" sandbox-pr1-finding.orcareview finding
