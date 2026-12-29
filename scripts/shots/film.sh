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
mkdir -p .shots
lock=$work.lock
mkdir "$lock" 2>/dev/null || { echo "Filming already owns $lock (remove it if the previous run was killed)." >&2; exit 1; }
trap 'rmdir "$lock"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
rm -rf "$work"
mkdir -p "$work/pics"
git rev-parse HEAD > "$work/commit.txt"
if command -v ffmpeg >/dev/null; then ffmpeg -version | sed -n '1p' > "$work/ffmpeg.txt"; fi
SHOTS_DIR="$work" sh scripts/shots/build.sh
case "$name" in
  demo|--shoot)
    mkdir -p "$work/stage/holds"
    time node scripts/shots/film/shoot.mjs
    if [ "$name" = --shoot ]; then mv "$work/stage/holds" "$work/holds"; exit 0; fi
    sh scripts/shots/film/render.sh
    ;;
  *) time node scripts/shots/film/readme/shoot.mjs "$name" ;;
esac
