#!/bin/sh
set -eu
branch=bot/refresh-readme-images
images_only() {
  paths=$(git diff --name-only --no-renames --ignore-submodules=none "$1" --) || return 1
  [ -z "$paths" ] || {
    printf '%s\n' "$paths" | grep -vxE 'assets/((screenshot|pr)-(dark|light)\.png|shots\.sha)' >&2
    [ "$?" -eq 1 ]
  }
}
base=$(git rev-parse HEAD)
git fetch origin main
if [ "$(git rev-parse FETCH_HEAD)" != "$base" ]; then
  echo 'main advanced during rendering. The next run will render the newer commit.'
  exit 0
fi
pr=$(gh pr list --base main --head "$branch" --state open --json isCrossRepository,number \
  --jq '[.[] | select(.isCrossRepository | not)][0].number // empty')
if [ "${IMAGES_CHANGED:-true}" != true ]; then
  if [ -n "$pr" ]; then gh pr close "$pr"; fi
  # A completed no-change capture advances the baseline without an image commit.
  if [ "$IMAGES_CHANGED" = false ]; then git push origin "$base:refs/heads/bot/readme-images-checked"; fi
  exit 0
fi
[ "$(cat assets/shots.sha)" = "$base" ]
set -- -p "$base"
previous=
if git ls-remote --exit-code origin "refs/heads/$branch" >/dev/null; then
  git fetch origin "$branch"
  previous=$(git rev-parse FETCH_HEAD)
  # Keep the previous tip as a parent so concurrent branch changes reject a normal push.
  if ! git merge-base --is-ancestor "$previous" "$base"; then
    if ! images_only "$base...$previous"; then
      echo "$branch contains changes outside the generated images." >&2
      exit 1
    fi
    set -- "$@" -p "$previous"
  fi
else
  [ "$?" -eq 2 ] || exit 1
fi
git add -- assets/screenshot-dark.png assets/screenshot-light.png assets/pr-dark.png assets/pr-light.png assets/shots.sha
tree=$(git write-tree)
if [ "$tree" != "${TESTED_TREE:-}" ]; then
  echo 'The image candidate differs from the tree tested by the render job.' >&2
  exit 1
fi
if [ -n "$previous" ] && [ "$tree" = "$(git rev-parse "$previous^{tree}")" ]; then
  commit=$previous
else
  git config user.name 'github-actions[bot]'
  git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
  commit=$(git commit-tree "$tree" "$@" -m 'Refresh README images')
fi
if ! images_only "$base...$commit"; then
  echo "Image PR would change files outside the generated README images and assets/shots.sha." >&2
  exit 1
fi
node "$(dirname "$0")/../catalog-files.mjs" "$commit"
if [ "$commit" != "$previous" ]; then git push origin "$commit:refs/heads/$branch"; fi
if [ -z "$pr" ]; then
  body=$(mktemp)
  trap 'rm -f "$body"' EXIT
  printf '%s\n' '## What' '' 'Refresh the light and dark images for the sample review and pull request.' '' \
    '## Why' '' 'Keep the README and catalog images current with the screens on main.' '' \
    '## Visual proof' '' 'The four PNGs in this PR are the seeded Ubuntu captures.' '' \
    '## Testing' '' "The [refresh run]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID) checked the README, MCP bundle and smoke test." '' \
    '## Risk' '' '**Level:** Low. Updates only the images and their source commit.' '' \
    '## Checklist' '' '- [x] Shots use seeded data only' > "$body"
  pr=$(gh pr create --base main --head "$branch" --title 'Refresh README images' \
    --body-file "$body")
fi
for delay in 0 1 2 3 4; do
  if [ "$delay" -gt 0 ]; then sleep "$delay"; fi
  if head=$(gh pr view "$pr" --json headRefOid --jq .headRefOid) && [ "$head" = "$commit" ]; then break; fi
done
if [ "$head" != "$commit" ]; then
  echo "GitHub has not reported the checked head $commit for image PR $pr." >&2
  exit 1
fi
if result=$(gh pr merge "$pr" --auto --merge --match-head-commit "$commit" 2>&1); then
  printf '%s\n' "$result"
else
  printf '%s\n' "$result" >&2
  case "$result" in
    'GraphQL: Pull request Protected branch rules not configured for this branch (enablePullRequestAutoMerge)')
      gh pr merge "$pr" --merge --match-head-commit "$commit"
      ;;
    *) exit 1 ;;
  esac
fi
