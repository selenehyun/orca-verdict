#!/bin/sh
set -eu
head=${1:-HEAD}
baseline=${2:-$(git show "$head:assets/shots.sha" 2>/dev/null || true)}
if [ "$#" -lt 2 ] && checked=$(git rev-parse --verify refs/remotes/origin/bot/readme-images-checked 2>/dev/null) &&
    git merge-base --is-ancestor "$checked" "$head" &&
    { [ -z "$baseline" ] || git merge-base --is-ancestor "$baseline" "$checked"; }; then
  baseline=$checked
fi
if [ -z "$baseline" ] || ! git merge-base --is-ancestor "$baseline" "$head" 2>/dev/null; then
  echo true
elif git diff --quiet "$baseline" "$head" -- editor/ src/ vendor/monaco/ scripts/shots/ examples/sample-en.orcareview assets/ orca-plugin.json \
    scripts/docs.mjs tsconfig.json .github/workflows/refresh-readme-images.yml \
    ':(exclude)assets/shots.sha' ':(exclude)assets/screenshot-dark.png' ':(exclude)assets/screenshot-light.png' \
    ':(exclude)assets/pr-dark.png' ':(exclude)assets/pr-light.png'; then
  echo false
else
  echo true
fi
