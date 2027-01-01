#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
name=${1:-all}
case "$name" in
  all) names='moved formatting history hover pictures ask review-md usages' ;;
  moved|formatting|history|hover|pictures|ask|review-md|usages) names=$name ;;
  *) echo "Unknown film: $name" >&2; exit 2 ;;
esac
work=.shots/film
mkdir -p "$work"
lock=$work.lock
mkdir "$lock" 2>/dev/null || { echo "Remove $lock only after checking that no filming in this checkout is still running." >&2; exit 1; }
dest=
child= starting= stopped=
stop() {
  if [ -n "$starting" ] && [ -z "$child" ]; then stopped=1; return; fi
  trap '' HUP INT TERM
  if [ -n "$child" ]; then
    kill -TERM "$child" 2>/dev/null || :
    wait "$child" || :
  fi
  exit 143
}
trap stop HUP INT TERM
run() {
  starting=1
  "$@" & child=$!
  starting=
  [ -z "$stopped" ] || stop
  wait "$child"
  child=
}
publish() {
  dest=$2
  if [ -d "$dest" ]; then mv "$dest" "$work/old"; fi
  mv "$1" "$dest"
  settle
  dest=
}
settle() {
  if [ -n "$dest" ] && [ -d "$work/old" ]; then
    if [ -e "$dest" ]; then rm -rf "$work/old"; else mv "$work/old" "$dest"; fi
  fi
}
trap 'settle; rmdir "$lock"' EXIT
if [ -e "$work/old" ]; then echo "Recover $work/old before filming again." >&2; exit 1; fi
(cd "$work"; rm -rf main.js pics stage commit.txt; mkdir pics stage)
git rev-parse HEAD > "$work/commit.txt"
# Let the foreground npm or render tools finish before releasing the lock.
SHOTS_DIR="$work" run sh -c 'trap "exit 143" TERM; sh scripts/shots/build.sh'
mkdir -p "$work/readme"
for film in $names; do
  mkdir -p "$work/stage"
  run node scripts/shots/film/readme/shoot.mjs "$film"
  publish "$work/stage" "$work/readme/$film"
done
