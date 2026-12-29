#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
name=${1:-demo}
case "$name" in
  all) names='moved formatting history hover pictures ask review-md usages' ;;
  demo|--shoot) names= ;;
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
(cd "$work"; rm -rf main.js pics composition stage commit.txt chrome.txt stream.json frames.log; mkdir pics stage)
git rev-parse HEAD > "$work/commit.txt"
# Let the foreground npm or render tools finish before releasing the lock.
SHOTS_DIR="$work" run sh -c 'trap "exit 143" TERM; sh scripts/shots/build.sh'
if [ -n "$names" ]; then
  mkdir -p "$work/readme"
  for film in $names; do
    mkdir -p "$work/stage"
    run node scripts/shots/film/readme/shoot.mjs "$film"
    publish "$work/stage" "$work/readme/$film"
  done
  exit 0
fi
mkdir "$work/stage/holds"
run node scripts/shots/film/shoot.mjs
if [ "$name" = --shoot ]; then publish "$work/stage/holds" "$work/holds"; exit 0; fi
run sh scripts/shots/film/render.sh
publish "$work/stage/holds" "$work/holds"
publish "$work/stage" "$work/out"
