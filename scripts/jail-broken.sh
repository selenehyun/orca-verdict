#!/bin/sh
# Breaks one part of the jail after another and runs its tests: our own cleanup may then fail, but a program that is not ours
# must live. Only on a machine GitHub made for .github/workflows/jail.yml: a mistake here could end programs that are not ours.
set -e
[ "$GITHUB_ACTIONS" = true ] && [ "$RUNNER_ENVIRONMENT" = github-hosted ] || { echo 'Only on a GitHub-hosted runner.' >&2; exit 1; }
cd "$(dirname "$0")/.."
parts='detached ps'
if [ "$(uname)" = Darwin ]; then parts="$parts profile process-info keep trap data"; else parts="$parts namespace"; fi
failed=
for part in $parts; do
  case $part in
    ps) ;; # the test puts a ps that talks nonsense first on PATH
    detached) perl -pi -e 's/detached: true/detached: false/' src/jail.ts ;;
    profile) perl -pi -e 's/\(deny default\)/(allow default)/' src/jail.ts ;;
    process-info) perl -ni -e 'print unless /^\(deny process-info\*\)$/' src/jail.ts ;;
    data) perl -ni -e 'print unless m{^\(deny file-read\* \(subpath "/System/Volumes/Data"\)\)$}' src/jail.ts ;; # the test only says what can be read then
    keep) perl -ni -e 'print unless /^read x <&4 .*`$/; print "`\n" if /^read x <&4 .*`$/' src/jail.ts ;;
    trap) perl -pi -e 's/`trap : TERM; /`/' src/jail.ts ;;
    namespace) perl -pi -e "s/'--unshare-all', (.*?)'--die-with-parent', '--proc', '\/proc'/'--unshare-user', '--ro-bind', '\/proc', '\/proc'/" src/jail.ts ;;
  esac
  if [ "$part" != ps ] && git diff --quiet -- src/jail.ts; then echo "Nothing was broken for: $part" >&2; exit 1; fi
  echo "== $part"
  git diff -U0 -- src/jail.ts | grep '^[-+][^-+]' || true
  JAIL_BROKEN=$part sh scripts/jail-test.sh src/jail.test.ts || failed="$failed $part"
  git checkout -q -- src/jail.ts
done
[ -z "$failed" ] || { echo "Failed with these parts broken:$failed" >&2; exit 1; }
