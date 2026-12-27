#!/bin/sh
# Runs tests that start real runs of a project's code: only on a machine GitHub made for .github/workflows/jail.yml.
[ "$GITHUB_ACTIONS" = true ] && [ "$RUNNER_ENVIRONMENT" = github-hosted ] || { echo 'Only on a GitHub-hosted runner.' >&2; exit 1; }
JAIL_JOB=1 ORCA_PLUGIN_TEST_ROOT="$PWD" exec node --import "$ORCA_TEST_REGISTER" --test --test-concurrency=1 --test-timeout=300000 --test-reporter=spec "$@"
