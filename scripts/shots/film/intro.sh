#!/bin/sh
# Run with Node 24, macOS Swift and ImageMagick. Chrome goes through the shots harness.
# ORCA_GEIST_FONT: the sidebar's font, when Orca is not at its macOS default path.
set -eu
out=$(cd "${1:?Usage: sh scripts/shots/film/intro.sh <output directory>}" && pwd)
cd "$(dirname "$0")/../../.."
work=$(mktemp -d "$out/intro.XXXXXX")
trap 'rm -rf "$work"' EXIT
src=scripts/shots/film/intro
kit=${ORCA_PLUGIN_TEST_REGISTER:-/Applications/Orca.app/Contents/Resources/app.asar.unpacked/resources/plugins/declarative/orca-test-register.mjs}

[ -n "${ORCA_GEIST_FONT:-}" ] || for ORCA_GEIST_FONT in /Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/assets/Geist-Variable*.woff2; do :; done
[ -f "$ORCA_GEIST_FONT" ] || { echo "Set ORCA_GEIST_FONT to Orca's Geist-Variable font." >&2; exit 1; }
export ORCA_GEIST_FONT

git rev-parse HEAD
ORCA_PLUGIN_TEST_ROOT="$PWD" node --import "$kit" "$src/sidebar.mjs" "$work"
SHOTS_DIR="$work" sh scripts/shots/build.sh
node --import ./scripts/shots/film/register.mjs "$src/shoot.mjs" "$work"
swiftc -O "$src/render.swift" -o "$work/render"
mkdir "$work/out"
"$work/render" "$work" "$work/out" assets/icon.png
set -- "$work"/out/part-*.png
row=1
while [ "$#" -ge 2 ]; do
  magick "$1" "$2" -resize 480x -bordercolor '#0a0a0c' -border 5 +append "$work/row-$row.png"
  row=$((row + 1))
  shift 2
done
magick "$work"/row-*.png -append "$work/out/sheet.png"
for file in "$work"/out/main.mp4 "$work"/out/sheet.png "$work"/out/part-*.png; do mv "$file" "$out/"; done
