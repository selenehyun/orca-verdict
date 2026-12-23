#!/bin/sh
# Run the shared CI checks, then the Orca and browser checks. Run in full before a release; a PR runs the steps that cover its diff (AGENTS.md).
set -e
export VERDICT_SKIP_MCP_POINTER=1
cd "$(dirname "$0")/.."
sh scripts/check-ci.sh
# shortcut: this line-based check catches literal executable names and headless flags; use the launcher for indirect commands too.
chrome=$(git grep -nIiE \
  -e '/Contents/MacOS/Google Chrome|--headless' \
  -e "(^|[;&|])[[:space:]]*(exec[[:space:]]+)?[\"']?([^[:space:]]*/)?(google-chrome(-stable)?|chromium(-browser)?|chrome(\.exe)?)[\"']?([[:space:]]|$)" \
  -e "(spawn|exec(File)?)(Sync)?[[:space:]]*\([[:space:]]*((process\.env\.)?CHROME([^[:alnum:]_]|$)|[\"']([^'\" ]*/)?(google-chrome(-stable)?|chromium(-browser)?|chrome(\.exe)?)[\"'])" \
  -e '\$\{?CHROME\}?"?[[:space:]]+-' \
  -- . ':!scripts/check.sh' ':!scripts/shots/chrome.sh') || [ "$?" -eq 1 ]
if printf '%s\n' "$chrome" | grep -vE "(^$|chrome\.sh|--use-mock-keychain([[:space:]\"']|$))"; then
  echo 'Launch Chrome through scripts/shots/chrome.sh or pass --use-mock-keychain.' >&2
  exit 1
fi
npx -y -p typescript@7.1.2 tsc -p .
(
  test_home=$(mktemp -d)
  trap 'rm -rf "$test_home"' EXIT
  export HOME="$test_home" USERPROFILE="$test_home"
  unset VERDICT_SKIP_MCP_POINTER
  mkdir "$test_home/.verdict"
  printf '%s\n' 'installed-server' > "$test_home/.verdict/mcp-server"
  orca plugin test . --json
  [ "$(cat "$test_home/.verdict/mcp-server")" = 'installed-server' ] || {
    echo 'The plugin tests overwrote the installed MCP pointer.' >&2
    exit 1
  }
)
orca plugin check . --json
# A frame entry that is missing, or that a module imports (Orca answers that import with HTML: a blank editor); check does not say so.
node scripts/frame-entries.mjs
node scripts/dev.mjs
orca plugin validate .dev-plugin --json
orca plugin validate . --json
# Reads HEAD's files as an install does, so commit first: file names, name collisions, the 2,000-file and 50 MiB limits.
orca plugin release-entry . --json
# Popovers, late answers, a worker restart, the keys and the cursor off (scripts/shots/real.mjs popup); Chrome and its fonts are macOS's here, as for the images.
if [ "$(uname)" = Darwin ]; then
  # External imports must resolve from the browser's /.shots/ URL.
  export SHOTS_DIR=.shots
  sh scripts/shots/build.sh --external:./vendor/monaco/monaco.js
  GH=remote HOME_WS=1 PERSIST=1 THEME=dark node scripts/shots/real.mjs normal sandbox-pr1 unified changed-behavior reopen
  GH=remote HOME_WS=1 PERSIST=1 THEME=light LOC=en node scripts/shots/real.mjs normal sandbox-pr1-finding unified changed-behavior
  GH=remote HOME_WS=1 PERSIST=1 W=760 node scripts/shots/real.mjs normal sandbox-pr1 unified changed-behavior
  GH=remote HOME_WS=1 PERSIST=1 node scripts/shots/real.mjs off sandbox-pr1 unified changed-behavior
  GH=remote HOME_WS=1 PERSIST=1 node scripts/shots/real.mjs normal sandbox-pr1-finding unified changed-behavior decided
  GH=remote HOME_WS=1 PERSIST=1 W=760 node scripts/shots/real.mjs normal sandbox-pr1 unified changed-behavior escape
  for view in unified split; do
    GH=remote HOME_WS=1 PERSIST=1 node scripts/shots/real.mjs normal sandbox-pr1 "$view" changed-behavior delete
  done
  for scenario in default off toggle toggle-slow retry-off retry-head staged partial failed malformed stale stale-review; do
    GH=remote HOME_WS=1 PERSIST=1 node scripts/shots/real.mjs normal sandbox-pr1 unified changed-behavior "$scenario"
  done
  W=1400 THEME=dark node scripts/shots/real.mjs off get-started unified welcome
  W=1400 THEME=light node scripts/shots/real.mjs off get-started unified welcome
  W=600 THEME=dark node scripts/shots/real.mjs off get-started unified welcome
  W=900 node scripts/shots/real.mjs off sample unified finish-dialog
  W=900 node scripts/shots/real.mjs off sample unified finish-dialog ready
  W=1440 THEME=light node scripts/shots/real.mjs off sample unified finish-dialog files
  for scene in popup decision-autosave answer-recovery disk-recovery review-frames finish-command finding-answers self-review-github walk-question-local agent-picker; do
    node scripts/shots/real.mjs off sample unified "$scene"
  done
  for theme in dark light; do
    THEME="$theme" W=320 node scripts/shots/real.mjs off sample unified popup cursor-menu
  done
  node scripts/shots/real.mjs normal sample unified focus-view
  GH=remote THEME=light node scripts/shots/real.mjs normal sandbox-pr1 unified focus-view
  GH=remote HOME_WS=1 DIRECTOR=off PERSIST=1 node scripts/shots/real.mjs quiet sandbox-pr1 unified tabswitch-cache
  GH=remote HOME_WS=1 DIRECTOR=off node scripts/shots/real.mjs quiet sandbox-pr1 unified reopened
  node scripts/shots/real.mjs quiet sandbox-pr1 unified refresh-pinned worker
  for pr in remote checkout; do
    for size in small large; do
      GH="$pr" HOME_WS=1 DIRECTOR=off node scripts/shots/real.mjs quiet sandbox-pr1 unified refresh-pinned "$size"
    done
  done
  GH=checkout W=760 node scripts/shots/real.mjs off sandbox-pr1 unified agent-picker-pr
  GH=remote W=760 PICKER_PR=fail node scripts/shots/real.mjs off sandbox-pr1 unified agent-picker-pr
  GH=remote W=760 PICKER_PR=slow SELECTION_REDUCED=1 node scripts/shots/real.mjs off sandbox-pr1 unified agent-picker-pr
  for theme in dark light; do
    for width in 1400 1000 620; do
      THEME="$theme" W="$width" node scripts/shots/real.mjs off sample unified order dense
    done
  done
  for pr in remote checkout; do
    GH="$pr" HOME_WS=1 node scripts/shots/real.mjs off sandbox-pr1 unified order bundles
  done
  node scripts/shots/real.mjs off sample unified order map-restore
  for theme in dark light; do
    THEME="$theme" node scripts/shots/real.mjs off sample unified order review-md
  done
  for pr in remote checkout; do
    for cursor in off normal; do
      GH="$pr" node scripts/shots/real.mjs "$cursor" sandbox-pr1 unified order model-pr
    done
  done
  for scenario in missing throw many closed reject jump; do
    LOC=en node scripts/shots/real.mjs off syntax split syntax "$scenario"
  done
  GH=checkout LOC=en node scripts/shots/real.mjs off syntax split syntax thread
  for theme in dark light; do
    LOC=en THEME="$theme" W=900 WRAP=on node scripts/shots/real.mjs off answer-agents unified answer-agents
    THEME="$theme" node scripts/shots/real.mjs off sample unified walk-question
    THEME="$theme" node scripts/shots/real.mjs off sample split monaco-icons
    for mode in split unified; do
      THEME="$theme" LOC=en node scripts/shots/real.mjs off syntax "$mode" syntax
      THEME="$theme" LOC=en node scripts/shots/real.mjs off syntax "$mode" syntax deleted
      THEME="$theme" WRAP=on node scripts/shots/real.mjs off sample "$mode" finding-range
      for width in 1440 900; do
        THEME="$theme" W="$width" WRAP=on node scripts/shots/real.mjs off sample "$mode" finding-height
        THEME="$theme" W="$width" WRAP=on node scripts/shots/real.mjs quiet sample "$mode" finding-thread-width
      done
    done
  done
  for locale in ko en; do
    LOC="$locale" node scripts/shots/real.mjs off sample unified explanation-toggle-copy
  done
  GH=remote node scripts/shots/real.mjs off sandbox-pr1 unified explanation-dot-stack
  GH=remote THEME=light LOC=en node scripts/shots/real.mjs off sandbox-pr1 split explanation-dot-stack
  GH=remote EXPLAIN_LINE_HEIGHT=14 node scripts/shots/real.mjs off sandbox-pr1 unified explanation-dot-stack
  node scripts/shots/real.mjs off sandbox-pr1-finding unified walk-pr-import
  GH=remote LOCAL=intent node scripts/shots/real.mjs off sandbox-pr1-finding unified pr-intent
  GH=remote node scripts/shots/real.mjs off sandbox-pr1-finding unified pr-intent
  node scripts/shots/real.mjs off sample unified pr-intent
  GH=checkout LOCAL=intent-late node scripts/shots/real.mjs quiet sample unified pr-intent
  GH=remote MOVED=1 LOCAL=intent node scripts/shots/real.mjs quiet sandbox-pr1 unified pr-intent
  GH=remote PERSIST=marks node scripts/shots/real.mjs quiet sandbox-pr1 unified gh selection-marks
  GH=remote PERSIST=marks node scripts/shots/real.mjs quiet sandbox-pr1 unified gh selection-mark-group
  node scripts/shots/real.mjs active sample unified walk-motion
  node scripts/shots/real.mjs active sample unified walk-glide
  node scripts/shots/real.mjs active sample unified walk-anchor
  node scripts/shots/real.mjs active sample split walk-return
  GH=remote node scripts/shots/real.mjs off sandbox-pr1-finding unified gh finding-ghost
  GH=remote node scripts/shots/real.mjs off sandbox-pr1-finding split gh finding-answer-refresh
  GH=remote W=650 node scripts/shots/real.mjs off sandbox-pr1-finding split gh narrow-deleted-citation
  ANSWER_BOX=1 node scripts/shots/real.mjs quiet sample-ex unified step-selection
  node scripts/shots/real.mjs quiet sample unified drag-explain
  (
    test_home=$(mktemp -d)
    trap 'rm -rf "$test_home"' EXIT
    HOME="$test_home" USERPROFILE="$test_home" GH=remote AGENT=working ANSWER_BOX=1 PERSIST=marks node scripts/shots/real.mjs quiet sandbox-pr1-finding unified gh selection-question
  )
  GH=remote AGENT=working node scripts/shots/real.mjs quiet sandbox-pr1 unified gh line-answers
  GH=remote AGENT=working ANSWER_SELF=1 PREFIX=self- node scripts/shots/real.mjs off sandbox-pr1 unified gh line-answers
  GH=remote AGENT=working ANSWER_SELF=1 ANSWER_TEST=edited PREFIX=edited- node scripts/shots/real.mjs off sandbox-pr1 unified gh line-answers
  GH=remote AGENT=working ANSWER_SELF=1 ANSWER_TEST=unpinned PREFIX=unpinned- node scripts/shots/real.mjs off sandbox-pr1 unified gh line-answers
  GH=remote AGENT=working ANSWER_TEST=sequence PREFIX=sequence- node scripts/shots/real.mjs quiet sandbox-pr1 unified gh line-answers
  GH=remote AGENT=working node scripts/shots/real.mjs off sandbox-pr1 unified gh threadask
  GH=remote LOC=en node scripts/shots/real.mjs quiet sandbox-pr1 unified gh optimistic
  GH=remote node scripts/shots/real.mjs off sandbox-pr1 unified gh thread-in-folded-file
  GH=remote node scripts/shots/real.mjs off sandbox-pr1 unified gh comment-times
  GH=remote THEME=light LOC=en node scripts/shots/real.mjs off sandbox-pr1 unified gh comment-times
  for mode in remote checkout; do
    GH="$mode" HOME_WS=1 PREFIX="$mode-" node scripts/shots/real.mjs off sandbox-pr1 unified gh resolved-thread
  done
  for layout in unified split; do
    for scenario in line folded undrawn bottom walk unresolved outdated interrupt-wheel interrupt-thread; do
      GH=remote LOCAL="$scenario" node scripts/shots/real.mjs off thread-scroll "$layout" gh thread-scroll
    done
    for scenario in line unresolved outdated; do
      GH=checkout HOME_WS=1 LOCAL="$scenario" node scripts/shots/real.mjs off thread-scroll "$layout" gh thread-scroll
    done
  done
  for layout in unified split; do
    for slow in 1 2; do
      SLOW="$slow" GH=remote LOCAL=steady node scripts/shots/real.mjs off thread-scroll "$layout" gh thread-steady
    done
  done
  for scenario in stacked apart-fold left-zone refresh focus slow-diff; do
    GH=remote LOCAL="$scenario" node scripts/shots/real.mjs off thread-scroll split gh thread-scroll
  done
  for theme in dark light; do
    GH=remote LOCAL=markdown THEME="$theme" LOC=en W=1100 node scripts/shots/real.mjs off thread-scroll unified gh markdown
  done
  sh scripts/shots/drafts.sh
fi
for theme in dark light; do
  THEME="$theme" node scripts/flow.mjs --question-progress
done
node scripts/smoke.mjs --dev
