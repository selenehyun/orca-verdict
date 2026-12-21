#!/bin/sh
# Seed each local review box, drop its editor frame, then assert what comes back.
cd "$(dirname "$0")/../.." || exit 1
export PREFIX="${1:-drafts-}"
failed=0
for kind in comment dismiss ask walk aside late scope scope-race duplicate empty finding identity blank live-edit long-finding restored-edit digits; do
  file=sample
  [ "$kind" != walk ] || file=sample-ex
  shot_home=$(mktemp -d) || exit 1
  home_ws=drafts
  [ "$kind" != late ] || home_ws=drafts-late
  HOME="$shot_home" PERSIST=1 HOME_WS="$home_ws" node scripts/shots/real.mjs quiet "$file" unified gh draft-remount "$kind" || failed=1
  rm -rf "$shot_home"
done
shot_home=$(mktemp -d) || exit 1
HOME="$shot_home" PERSIST=1 HOME_WS=drafts node scripts/shots/real.mjs quiet sample unified gh draft-followup 11 || failed=1
rm -rf "$shot_home"
exit "$failed"
