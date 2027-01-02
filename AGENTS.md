# Checks

- **Before every push**, including drafts: commit, then run tsc, `sh scripts/check-ci.sh` and the unit tests of the changed files ([Develop](docs/reference.md#develop)). Before opening a PR, check its proposed body with `PR_BODY="$(cat path/to/pr-body.md)" sh scripts/check-ci.sh`.
- **Related scenes:** list the affected scenes under Testing before review. The reviewer checks that they cover the diff and lists missing ones as Should fix. After Ship, run those scenes (at least one) and link the run ([Develop](docs/reference.md#develop)). The same timing applies to required full, same-screen and jail checks. All must pass on the exact head that merges. A changed head needs a new run. A docs-only PR needs no scenes.
  - When the diff changes a key, cursor or scroll rule for every box or card, choose the scenes by what they do, not by name: search `scripts/shots/real.mjs` for that key and selector (such as `'Tab'` or `.gh-compose textarea`) and take every scene that uses them.
- **Full check:** the same run with every scene. It runs on `main` for its newest commit; if it fails there, fixing it goes before other merges. Keep every check in it at full strength. A PR needs it before merging, instead of the related scenes, when it:
  - changes how the frame starts: first load, restore or the storage format;
  - changes shared style tokens or parts used everywhere;
  - changes any shared box path in `compose`, `wireBox` or `focusSoon` (editor/github.ts), `TextBox` (editor/ui.tsx), `showOpened`, `showInZone`, `scrollIntoDiffView` or `focusUnseen` (editor/diff.ts), `readingPlace`, `keepReadingScroll`, `focusBox` or `keepTyping` (editor/main.ts), or `show` (editor/line-history.tsx);
  - changes what every scene runs on: the workflow, or code in `scripts/shots/` that is not for particular scenes, such as `scenes.mjs`, `build.sh`, `index.html`, `stub.js` or the shared helpers in `real.mjs`;
  - changes or removes a line that is already in `scenes.txt`. Only adding lines does not: the added scenes are related scenes;
  - moves a zone to React;
  - is the release PR.
- **Scenes on a Mac:** run one only to write a new one, to find why one failed, or for the same-screen check of a move to React when GitHub cannot play it, or for the picture of a zone without a part.
- **Tests that end processes run on GitHub only** (`hostedTest` and `elsewhere`, from `src/hosted.mjs`; elsewhere they are skipped): never run them, or any other code or probe that ends processes, on a person's computer, whoever started those processes; only closing your own child through its handle is fine (not one from `spawnCli`: its `kill` ends a group). `scripts/hosted.test.mjs` finds an unmarked one by its text, but not every one.
- Run the live Codex flow (`node scripts/flow.mjs` without arguments) only right before a release, as required by [Releasing](docs/reference.md#releasing). Its worker ends the agent CLIs it starts by their process group: the one exception to the rule above.
- If a check fails, fix the cause before re-running. If it fails twice, stop and report.

# UX criteria

Check every change to a screen or feature against these criteria before its PR is ready. Reviewers check the same criteria. Name any conflict under Risk in the PR body. The [style guide](docs/styleguide.md) has the details.

1. **The flow never breaks.** Keep the whole review on one screen, without needless waits or work the person has to carry from step to step. Keep what the person is reading in place and redraw only what changed.
2. **Nothing fails silently.** Show the result or acknowledge the press at once. Follow [Feedback by duration](docs/styleguide.md#feedback-by-duration) while work runs. Show distinct states for waiting, success and failure. Use the [error wording rules](docs/styleguide.md#words) where the failure happened. Never report running work as failed.
3. **Take away before adding.** Use an existing place or control before adding a button, box or bar. Fold or hide what needs no attention. Make what needs attention easy to see.
4. **Nothing new to learn.** Use Orca’s look, GitHub’s review behaviour, VS Code’s code navigation and their terms. Use a new name only when none of them has one for the same thing. Ask the owner before making up a name or a look.
5. **The person reviews, AI assists.** AI never takes the lead on the screen and never stands in the way of reading.

# Repo rules

- **Never load the plugin.** No `orca plugin dev load|reload|unload|watch`, no `--approve`. Only the owner's main checkout is loaded in Orca; it is reloaded after merges ([why](docs/reference.md#parallel-development)).
- **Shots:** use the headless harness in `scripts/shots/` with the seeded sample reviews only, never real repos' data. One exception: for a components panel, `orca plugin shot . --scenario` ([Tests](#tests)), only while Orca's window is already hidden or minimized; never minimize it yourself. Never show, focus or activate the owner's Orca window. Launch any headless Chrome, in the harness or in a one-off probe script, with `--use-mock-keychain`: without it, Chrome under the agent sandbox cannot reach the login keychain and floods the owner's screen with "keychain not found" dialogs. Use `sh scripts/shots/chrome.sh` to pass the flag automatically. `sh scripts/shots/parts.sh [name] [--dark|--light]` draws single parts of the screen in their states ([Parts](docs/styleguide.md#parts)).
- **Look of the review screen:** read [docs/styleguide.md](docs/styleguide.md) before any change to what the review screen looks like.
- **Texts on the screen:** before adding or changing one, read [Words](docs/styleguide.md#words) and the [glossary](src/i18n/GLOSSARY.md). Add a new or replaced term to the glossary in the same PR, and show the texts in the PR body as a table (before, after).
- **UI PRs:** review your shots with [docs/ux-review.md](docs/ux-review.md) and put its "Top fixes" in your report, not the PR conversation.
- **Moving the screen to React:** a PR that moves a zone changes nothing a person can see or meet: prove it on GitHub, on the pushed head, with every scene of the zone: `gh workflow run same-screen.yml -f ref=<branch> -f scenes='<scenes of the zone>'`, three runs with all five sizes ([how](docs/reference.md#same-screen-check)). No run may end with exit 1. An entry behind an exit 2 is fine only when the merge base with `main` against itself (`-f base_too=true`) shows the same one (scene, size and place), and the PR body names it with that run; treat any other as a difference ([limits](docs/reference.md#same-screen-check)). If the merge base against itself also ends with exit 1 there, the scene cannot prove the move: make it steady on `main` first. One quiet run of the merge base does not show that an entry is new, as something rare shows in few runs. Keep every promise in [docs/zones.md](docs/zones.md). Zones move in parallel, each in a PR of its own ([order](docs/zones.md#order-of-the-move)). Show the owner, for each PR, pictures of the zone before, after and their difference: draw its parts with `sh scripts/shots/parts.sh <name>` in a checkout of each side, or, for a zone without a part, the picture of one of its scenes on each side, and the difference with ImageMagick (`magick compare before.png after.png difference.png`) (exit 1 only means they differ). Replacing a control with Orca's component is a separate PR, shown to the owner. A zone that has moved gets new code in React only.
- **README:** UI, key, command, setting, review flow, MCP tool and manifest contribution changes update `README.md` or the relevant page in `docs/features/` in the same PR, or explain `README: no change needed — <reason>` in its body or latest commit message. The GIF follows with the release ([Releasing](docs/reference.md#releasing)). Keep the catalogue about current behavior and put usage details on the feature pages. Run `node scripts/docs.mjs` for the generated blocks and use the `readme-check` skill to review prose. Rerun after rebasing.
- **README and plugin-page pictures:** use the [regenerate-pictures skill](.agents/skills/regenerate-pictures/SKILL.md) to rebuild the seeded pictures and share the results with the owner before merging.
- **Host APIs:** read `orca skills get orca-plugin-authoring` (and `--reference testing|workflow|recipes|host-api`) instead of guessing. Follow the official template and recipe patterns.
- **Parallel development:** one worktree and branch per task. Rebase on `origin/main` before opening the PR. After that, rebase only when GitHub reports a conflict or the PR needs something that is only on the newer `main`; otherwise merge it as it is. `main` moving on is no reason to rebase or rerun checks, except for the release PR ([Releasing](docs/reference.md#releasing)). Keep diffs focused; never drop others' work when resolving conflicts.
- **PRs:** fill in [the template](.github/pull_request_template.md). Self-review results are recorded only by ticking its box, never as PR comments.
- **Review readiness:** open PRs as drafts. Once `ponytail-review` says Ship, tick its box, then mark the PR ready for review. If you change the PR's own diff after that, convert it back to draft, clear the box, and review the new diff.
- **Merge gate:** every PR, including docs and release PRs, must pass `ponytail-review` on the whole diff against `origin/main` before merging (`/ponytail:ponytail-review` in Claude Code, the ponytail plugin's `ponytail-review` in Codex). A pass ends with `Verdict: Ship.` or `Looks good. Ship.` and has no Must fix or Should fix items. Nice to have items may stay. The pass belongs to the reviewed commit. Rerun after any change to the PR's own diff, including conflict resolutions. A clean rebase that preserves the diff keeps the pass. Fix findings. If you dispute a finding, have no pass after three rounds, or cannot use the skill, do not merge. Stop and report to whoever gave you the task. This gate is in addition to the related scenes or full check, green CI and the correctness review. Include findings and the reviewed commit in your report and record the pass in the PR only by ticking its box. CI requires the tick. It records your claim and cannot verify the review ran or the diff stayed the same.
- **Progress:** mark your worktree when implementation is done, the PR is open, and it is merged:
  `orca worktree set --worktree active --workspace-status in-progress|in-review|completed --comment '<what just happened; next step>' --json`
- **Manifest:** a change to commands, keybindings, hooks or capabilities changes the approval fingerprint. Say so in the PR.

# Tests

Fixes for reported problems must ship a regression test that fails with the fix reverted and passes with it restored. For UI problems, include a seeded headless check of the real screen state in `scripts/shots/` or the `--question-progress` path in `scripts/flow.mjs`. For other changes, prefer proving the behavior with a shot, smoke script, or CLI run before adding a test.

For the layout of a components panel (the sidebar), before and after pictures in the PR are the check, in place of a test that imitates the screen: `orca plugin shot . --scenario <name> --width 304 --theme light|dark`. It needs Orca's window minimized, so it is not part of `scripts/check.sh`. A layout problem the owner reports still needs its regression test.

- Keep a test only if it fails when your change is reverted, and its expected values are hardcoded.
- Call real code with minimal mocks; size it to the change (a one-line fix gets about one case).
- Never: tests that assert only mock calls, pin constants/defaults/copy/translations (the glossary's agreed terms are checked by `scripts/terms-policy.mjs`), use production logic as the oracle (`expect(out).toBe(buildX(input))`), or count work and wall time.
- No exports, wrappers or code paths only for tests.

More in Orca's [test anti-patterns](https://github.com/stablyai/orca/blob/main/docs/agents-md-refs/test-antipatterns.md).

# Footguns

- Never commit a symlink: Orca refuses to load or install the plugin, and `orca plugin validate` does not notice (`scripts/check.sh` does). A dev load also reads ignored files such as `.shots/`: no symlinks there either, and they count toward its 2,000-entry and 50 MiB limits.
- `orca plugin validate` checks host calls only in the first 64 files and 512 imports the entries load, then warns that the rest were not checked. That one warning is expected, so add files freely: `node scripts/validate.mjs` (in `src/validate.test.ts` and `scripts/check.sh`) checks every loaded file in groups below the limits and fails on anything else. Validate never follows a folder import such as `./cursor`: name `./cursor/index` (the script fails on one). Keep a `node:*` import out of what the editor loads (`src/frame-imports.test.ts`).
- `~/.verdict/mcp-server` and the dev key `local.verdict` are one per machine: loading from a worktree swaps them for every agent.
- Shortcuts: never hard-code `metaKey`; use the platform modifier (Cmd on macOS, Ctrl elsewhere).
