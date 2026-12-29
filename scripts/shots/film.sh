#!/bin/sh
# Shoot with the real editor bundle; render only where the workflow installs HyperFrames.
set -eu
cd "$(dirname "$0")/../.."
case "${1:-demo}" in
  demo|--shoot) ;;
  *) echo 'Usage: sh scripts/shots/film.sh [demo|--shoot]' >&2; exit 2 ;;
esac
work=.shots/film
mkdir -p "$work"
lock=$work.lock
mkdir "$lock" 2>/dev/null || { echo "Remove $lock only after checking that no filming in this checkout is still running." >&2; exit 1; }
trap 'rmdir "$lock"' EXIT
child= stopped=
stop() {
  stopped=1
  [ -n "$child" ] || return 0
  trap '' HUP INT TERM
  kill -TERM "$child" 2>/dev/null || :
  wait "$child" || :
  exit 143
}
trap stop HUP INT TERM
run() {
  [ -z "$stopped" ] || exit 143
  "$@" & child=$!
  [ -z "$stopped" ] || stop
  wait "$child"
  child=
}
publish() {
  [ -z "$stopped" ] || exit 143
  if [ -d "$2" ]; then mv "$2" "$work/old"; fi
  if [ -z "$stopped" ] && mv "$1" "$2"; then rm -rf "$work/old"; return; fi
  if [ -d "$work/old" ]; then mv "$work/old" "$2"; fi
  [ -z "$stopped" ] || exit 143
  return 1
}
cd "$work"
if [ -e old ]; then echo "Recover $work/old before filming again." >&2; exit 1; fi
rm -rf main.js pics composition stage commit.txt chrome.txt stream.json frames.log
mkdir pics stage
cd ../..
git rev-parse HEAD > "$work/commit.txt"
# Let the foreground npm or render tools finish before releasing the lock.
SHOTS_DIR="$work" run sh -c 'trap "exit 143" TERM; sh scripts/shots/build.sh'
mkdir "$work/stage/holds"
run node scripts/shots/film/shoot.mjs
if [ "${1:-demo}" = --shoot ]; then publish "$work/stage/holds" "$work/holds"; exit 0; fi
run sh scripts/shots/film/render.sh
publish "$work/stage/holds" "$work/holds"
publish "$work/stage" "$work/out"
