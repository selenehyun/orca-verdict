#!/bin/sh
# Shoot with the real editor bundle; render only where the workflow installs HyperFrames.
set -eu
cd "$(dirname "$0")/../.."
case "${1:-demo}" in
  demo|--shoot) ;;
  *) echo 'Usage: sh scripts/shots/film.sh [demo|--shoot]' >&2; exit 2 ;;
esac
work=.shots/film
mkdir -p .shots
lock=$work.lock
mkdir "$lock" 2>/dev/null || { echo "Filming already owns $lock (remove it if the previous run was killed)." >&2; exit 1; }
trap 'rmdir "$lock"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
rm -rf "$work"
mkdir -p "$work/pics" "$work/stage/holds"
git rev-parse HEAD > "$work/commit.txt"
if command -v ffmpeg >/dev/null; then ffmpeg -version | sed -n '1p' > "$work/ffmpeg.txt"; fi
SHOTS_DIR="$work" sh scripts/shots/build.sh
time node scripts/shots/film/shoot.mjs
if [ "${1:-demo}" = --shoot ]; then mv "$work/stage/holds" "$work/holds"; exit 0; fi
sh scripts/shots/film/render.sh
