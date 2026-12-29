#!/bin/sh
# Shoot with the real editor bundle; render only where the workflow installs HyperFrames.
set -eu
cd "$(dirname "$0")/../.."
name=${1:-demo}
case "$name" in
  demo|--shoot|moved|formatting|history|hover|pictures|ask|review-md|usages|all) ;;
  *) echo "Unknown film: $name" >&2; exit 2 ;;
esac
work=.shots/film
mkdir -p "$work/pics" "$work/holds"
rm -f "$work"/pics/failed-*.png
SHOTS_DIR="$work" sh scripts/shots/build.sh
case "$name" in
  demo|--shoot)
    time node scripts/shots/film/shoot.mjs
    [ "$name" != --shoot ] || exit 0
    sh scripts/shots/film/render.sh
    ;;
  *) time node scripts/shots/film/readme/shoot.mjs "$name" ;;
esac
