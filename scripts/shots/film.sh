#!/bin/sh
# Shoot with the real editor bundle; render only where the workflow installs HyperFrames.
set -eu
cd "$(dirname "$0")/../.."
case "${1:-demo}" in
  demo|--shoot) ;;
  *) echo 'Usage: sh scripts/shots/film.sh [demo|--shoot]' >&2; exit 2 ;;
esac
work=.shots/film
mkdir -p "$work/pics" "$work/holds"
rm -f "$work"/pics/failed-*.png
SHOTS_DIR="$work" sh scripts/shots/build.sh
time node scripts/shots/film/shoot.mjs
[ "${1:-demo}" != --shoot ] || exit 0
sh scripts/shots/film/render.sh
