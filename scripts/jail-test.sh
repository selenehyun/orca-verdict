#!/bin/sh
# Runs tests that start real runs of a project's code: only on a machine GitHub made for .github/workflows/jail.yml.
[ "$GITHUB_ACTIONS" = true ] && [ "$RUNNER_ENVIRONMENT" = github-hosted ] || { echo 'Only on a GitHub-hosted runner.' >&2; exit 1; }
count=$(mktemp)
JAIL_JOB=1 ORCA_PLUGIN_TEST_ROOT="$PWD" node --import "$ORCA_TEST_REGISTER" --test --test-concurrency=1 --test-timeout=300000 \
  --test-reporter=spec --test-reporter-destination=stdout --test-reporter=tap --test-reporter-destination="$count" "$@" || exit
# A skipped test proves nothing, and the runner calls it green.
grep -qx '# skipped 0' "$count" || { echo 'Tests were skipped in the job made for them.' >&2; exit 1; }
# Orca runs a plugin's worker in Bun, where the end of a child is told by other code: the same tests there.
for file; do JAIL_JOB=1 "$JAIL_BUN" --no-install --preload ./scripts/bun-test.mjs "$file" || exit; done
