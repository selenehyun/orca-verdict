# Verdict: reference

The full reference: layout, keys, data, the review loop and the document format. Korean strings quoted here are the Korean UI. Start with the [README](../README.md).

A desktop "review inbox" for an agent's code review. The agent writes a review with the MCP tools, a person judges each finding on the diff in Orca, and the agent reads the decisions back and fixes. Findings and decisions are never posted to a PR by themselves; in a review opened from a GitHub PR, the person posts comments and submits the review.

```mermaid
sequenceDiagram
  participant A as Agent (MCP: verdict)
  participant F as .orca/reviews/<id>.orcareview
  participant E as Verdict editor
  participant W as Worker
  A->>F: review_create (findings + diff)
  E->>F: decisions, questions, notes (orca.document.session)
  A->>F: review_get_decisions → review_answer
  F-->>E: answer appears live (onReplace / merge by id)
  E->>F: finish → status submitted
  A->>F: review_attach_fix (hunks, checks) → 새 수정, 검사 in the header
  E->>W: plugin.request: openFile / status / refreshDiff
```

## Installation details

Orca selects the newest release tag. Verdict runs a worker, a custom editor and an MCP server. The printed approval command uses `--approve`. The fingerprint belongs to the selected release and changes with each version.

### Agent CLIs

Use a signed-in [Claude Code](https://claude.com/claude-code) CLI (`claude`) for the cursor director, Explain and Check. Verdict looks for `claude` on `PATH`, then in `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin` and `/usr/local/bin`. You can also set the path in settings. The `codex` CLI (0.145 or newer) also works for explain and check; it runs there without your own MCP servers, apps, plugins, hooks and saved command rules. A check may search the web, so its search queries can leave your computer. With some Codex models a search also sends recent text of the check, which can include code it has read.

Without a signed-in CLI, reviewing still works. The editor says the CLI is missing or signed out, the cursor falls back to its built-in rules, and explain and check are not available.

### How the MCP server is found

The installed Verdict worker writes its server path to `~/.verdict/mcp-server` when Orca starts it. Verdict Dev's generated manifest points straight to its own server. If a Claude session is missing the server, enable it for Claude and the workspace in Orca's MCP Servers settings, start a fresh Claude terminal there, and check `/mcp` before refreshing **Review skills**.

## Layout

| Path | What it is |
| --- | --- |
| `orca-plugin.json` | Manifest: custom editor, worker, commands, status bar item, setting, MCP server |
| `src/format.ts` | The `.orcareview` format: types, v1→v2 loading, validator, and the severity scale (given or inferred). Shared by every part |
| `src/decisions.ts` | Pure reducer (accept, dismiss, choose, undo, ask, note, submit) and progress counts; what counts as news for a notification; 마지막으로 본 이후 (what is new since the person's snapshot); and the rules for v4 findings: summary length, soft warnings (title too long or a defect name, message too long, Never Review categories), which action section a finding goes to, the fix hunks no finding claims (`looseHunks`) |
| `src/ledger-io.ts` | The per-branch decision ledger: entries from submitted decisions, matching a new finding to an old decision (`sameSymptom`), and (Node) reading, writing and `git diff` since the decision's commit. Also maps a self-review `10_report.json` or Claude Code code-review findings to `review_create` input |
| `src/review-md-looks.ts` | When Verdict looks for remarks to add to a `REVIEW.md`: counting the reviews, collecting the remarks, and the stored looks ([REVIEW.md](#reviewmd)) |
| `src/git.ts` | `git diff base...head` → files and hunks (worker and MCP only) |
| `src/diagram-source.ts` | What Mermaid may see of a diagram: anything that loads nothing from an answer, plain statements only from a GitHub comment |
| `src/explain.ts` | Walkthrough stops (claim, code, each trace hop) and the check that a step's file, lines and snippet are real |
| `src/diff-model.ts` | A file's hunks as Monaco's two texts, real line numbers per model line, where each card's view zone goes; the unified/split toggle state (review-wide mode, per-file overrides) |
| `src/moved.ts` | [Moved code](#moved-code): finds the blocks that were cut in one place and pasted in another, over the hunks of every file |
| `src/form-spans.ts`, `src/forms.mjs` | [Formatting changes](#formatting-changes): the first tells from the hunks which changed lines may differ only in form and folds them in the text, the second proves it over the two whole files, in the search thread |
| `src/gaps.ts` | [Skipped lines](#skipped-lines): how many each `@@` row stands for, the file with some of them open, and whether a text fits the hunks |
| `src/panel-model.ts` | The left panel as data: sections (one per scale level, `batch` levels last / 판정 완료), same-cause groups, the waiting and answered marks, answered groups first (`groupId`, else same title), counts, what a `batch` level's accept-all / dismiss-all acts on (`bulkIds`) and the finding-free files (seen = opened) |
| `src/format.ts` | The header's project checks (validation, gh rows, the one-word summary) |
| `editor/panel/` | The left panel in React, with its keys (J/K, Enter, Tab), resize handle and CSS |
| `src/screens.ts`, `editor/screens.tsx` | [Before and after images](#before-and-after-images): which snapshot belongs to which UI file and where two images differ; the box under a file's header, in React |
| `src/screen-maker.ts`, `src/screen-requests.ts`, `editor/make-screens.tsx` | [Images made with Storybook](#images-made-with-storybook): a run from the two commits to the images; what the frame asks about it; the button, the note and the progress |
| `src/jail.ts` | The sandbox a pull request's code runs in. It ends only the process group it started (`endsGroup` in `src/git.ts`). Its tests start real runs, so they run only in `.github/workflows/jail.yml` |
| `src/protocol.ts` | The typed editor ↔ worker contract (`PluginRequests`, `PluginPanelEvents`) |
| `src/worker.ts` | Worker: `review.bind` (binds a tab to the one local file that holds its review; with several, the person picks; every later request is served from that file, never the focus), `review.openFile`, `review.status`, `review.refreshDiff`, palette commands (open latest: the open review, else the focused workspace's newest review, a self-review `10_report.json` imported, or a Markdown-only self-review handed to an agent to `review_create`; every outcome shows on the status item), the director requests |
| `src/cursor/cue.ts` | The agent cursor's cue language: forms, anchors (`data-anchor` ids, line ranges, viewport edges), validator, the CLI's JSON schema |
| `src/cursor/engine.ts` | The cue queue and scheduler: priority, rate limits per quietness level, no repeats, yield to typing, stale cancel, rules first then the director's plan |
| `src/cursor/use.ts` | The cursor's usage record: its kinds and outcomes, which of them can be told, adding to a day, dropping days past 30 |
| `src/cursor/screen.ts`, `src/cursor/geometry.ts` | Events and the screen snapshot the director reads; form shapes, springs, line-rect math, guides to off-screen targets and the colour palettes. Also holds the instant fallback rules per event and the tutorial scripts |
| `src/director.ts` | The director: one `claude -p --input-format stream-json` process per open review, prompt, deadline, cache, prefetch |
| `editor/cursor/` | The cursor in the editor: `renderer.ts` (one element + dim layer, and the CSS), `anchors.ts` (targets → screen rects, and the input that becomes discrete events), `index.ts` (wiring), `settings.tsx` (the header's gear and View settings menu, in React) |
| `editor/sync.ts` | The only code that talks to the document: `session({ decode, encode, merge })`, merge by id |
| `editor/frame.html` | The editor's page: it loads `main.ts` and maps `orca/jsx-runtime` to React ([React in the review frame](#react-in-the-review-frame)). Orca answers a request for an entry with a page, so no module may import it (`scripts/frame-entries.mjs` checks) |
| `editor/main.ts` | The editor's core: session state, actions, `render()` and the Orca wiring. The other editor modules import from it and assign its state only through its setters |
| `editor/diff.ts` | The DOM helpers (`h`, `button`) and the diff: one Monaco diff editor per file, with cards, threads and outdated snippets as zones; the Monaco theme and the syntax colors of a diff that skips lines |
| `editor/order.tsx` | The review order: when it is asked for and kept, and its steps, map and file groups, in React |
| `editor/invite.tsx` | How a REVIEW.md draft stands, in the Review skills menu and in the box above the files, in React |
| `editor/bar.tsx` | The bottom bar, with the dismiss note and the 예상 비용 popover, in React |
| `editor/ui.tsx` | What the parts in React share: `drawIn` (where they are drawn), `Own` (an element made without React), the buttons and `TextBox` ([who owns what](zones.md#who-owns-what-in-a-zone-in-react)) |
| `editor/thread.tsx`, `editor/note.tsx` | A GitHub thread and comment, wherever they are drawn, and a note of the review, in React |
| `editor/finding-card.tsx` | The finding cards with their answers, ask box, comment box and buttons, in React; the walkthrough shares its parts, and the cursor gets an answer as an element |
| `editor/questions.tsx` | Question cards and the edits proposed in them, the boxes of a new comment or question, and the note of a changed behavior, in React |
| `editor/walkthrough.tsx` | What stands around the walkthrough's code: the steps, buttons, ask box and answers above it, the choice among several files, and the step's note, in React |
| `editor/header.tsx` | The header: the PR, the agent session, the review skills, the progress and the checks, in React |
| `editor/hint.tsx` | The hint line between the header and the code, with the lists of unsent texts and 마지막으로 본 이후, in React |
| `editor/controls.tsx` | The error note and the PR's state chip, which the header and the hint line share |
| `editor/cards.ts` | What the finding cards keep (height, folds, clocks), the hand-off, and the editor's keys |
| `editor/finish.tsx` | 마치기: the finish dialog with what the hand-off says, in React |
| `editor/walk.ts` | Explanations (whole files, checks, the walkthrough's state, editor and motion, 묻기), the cost ledger, what changed since the last look, and the 검사 indicator |
| `editor/window.tsx` | The frame of a window over the review: overlay, title, close button, `Esc`, and the review's keys off while it is open, in React |
| `editor/keys.tsx` | The window that [changes the keys](#changing-keys), in React |
| `editor/cursor-settings.tsx` | The window with [a switch for each thing the cursor does](#six-switches), in React; `editor/cursor-scenes.tsx` draws its pictures and `editor/cursor-preview.tsx` moves them |
| `editor/editor-settings.tsx` | The window with [how the code shows](#editor-settings), in React: formatting changes by kind, focus view, who last changed a line and explains, with sample code |
| `editor/style.ts` | The editor's CSS |
| `editor/conversation.tsx` | The **대화** tab: a PR's comments, review summaries and threads in one list, each entry drawn again only when it changed, and the one entry open over the diff at full width (`wideEl`), in React |
| `editor/moved.tsx` | [Moved code](#moved-code) on the diff: the blue lines, the bar beside them and the title above each end |
| `editor/forms.tsx` | [Formatting changes](#formatting-changes) on the diff: which rows are folded, their proof and their opening |
| `editor/gaps.ts` | [Skipped lines](#skipped-lines) on the diff: the buttons, the read on a press, and what is open |
| `editor/symbols.ts` | [Definitions and usages](#definitions-and-usages) and the [type on hover](#type-on-hover) in the editor: the jump, the way back and forward, and what feeds Monaco's own link, hover, peek and message |
| `src/symbols.ts`, `src/symbols-process.mjs`, `src/symbols-thread.mjs` | The search. The worker reads the reviewed commit (git, GitHub or the review's snapshot) and starts a process that holds the thread, so a search that runs out of memory can't end the worker. Hovers have a second one. The thread runs the TypeScript service over those texts, held in memory |
| `editor/line-history.tsx`, `editor/history-window.tsx`, `editor/line-note.tsx`, `src/line-history.ts` | The [line history](#line-history): the box under the lines, the window with a commit's whole file, the text at the end of the clicked line with its card, in React, and what the worker reads for it from git or GitHub |
| `vendor/monaco/` | monaco-editor 0.55.1 bundled to one ESM file (`monaco.js`, 3.6 MB), its CSS with Verdict's icon overrides, and its editor worker. `monaco.d.ts` is hand-written with only what the editor uses. Do not edit the generated files |
| `vendor/mermaid/`, `scripts/vendor-mermaid.sh` | The local Mermaid module loads on the first Mermaid block. It renders flowcharts with Dagre and sequence diagrams. The source stays available when a diagram cannot render. |
| `vendor/typescript/`, `scripts/vendor-typescript.sh` | TypeScript 5.9.3 as one minified file (3.5 MB) and the declarations of the language and the DOM. Loaded only by the search thread. Do not edit the generated files |
| `vendor/react/`, `scripts/vendor-react.sh` | React and react-dom 19.3.1 (Orca's version) as one production ES module, `react.js` (218 KB), and its types. `jsx-runtime.js` and `react-dom.js` only name parts of it. `react-dom.d.ts` and `csstype.d.ts` are hand-written; do not edit the other files |
| `vendor/orca-ui/`, `scripts/vendor-orca-ui.sh`, `scripts/orca-ui.css` | Orca's own components at one commit, bundled with Radix and their styles as `orca-ui.js` (181 KB). `src/` has Orca's files as they are, but for two small stand-ins that the script writes. `orca-ui.d.ts` is hand-written; do not edit the other files ([Orca's components](#orcas-components)) |
| `scripts/vendor-monaco.sh`, `scripts/monaco-entry.js` | Rebuild `vendor/monaco/` in a scratch npm folder: editor core, diff editor, and Monarch grammars for TS/JS/CSS/HTML/Markdown/shell/YAML/Python/Go/Rust plus a JSON tokenizer |
| `mcp/tools.ts`, `mcp/server.ts` | MCP tool handlers and a dependency-free stdio server |
| `mcp/server.mjs`, `mcp/tools.mjs` | `mcp/server.ts` and `mcp/tools.ts` bundled by `scripts/build-mcp.sh`; Orca runs server.mjs once per agent session, and it imports tools.mjs again whenever that file changes, so a long session never runs stale tools. Do not edit |
| `skills/init-review-md/SKILL.md` | The skill that drafts a `REVIEW.md`: installed with `npx skills add`, and returned by `review_guide` |
| `scripts/smoke.mjs` | End-to-end stdio smoke test of the bundled server |
| `scripts/check-ci.sh` | Runs the GitHub `docs` checks locally, without the one scene that runs there. Set `PR_BODY` to check a proposed PR body. |
| `scripts/check.sh` | Runs the shared CI checks first, then the full Orca, browser and dev MCP checks. GitHub runs it as the full check (next rows). |
| `scripts/shots/scenes.txt`, `scripts/shots/scenes.mjs` | The browser scenes of the full check, one command per line, and their runner. `check.sh` runs them all; the GitHub `full-check` runs one shard per job, about five minutes each by the seconds in the list, and can run only [chosen scenes](#develop). Add a new scene to the list only |
| `.github/workflows/full-check.yml` | The full check: every step of `check.sh`, on Linux, so it does not cover the Mac's Cmd keys and Apple fonts. One small job on a Mac tests that Chrome leaves no process behind there; a run of chosen scenes goes without it. Runs on pushes to `main`, where a newer push replaces a run that is still waiting, and on a branch's head when [started by hand](#develop), with all scenes or chosen ones. A run of chosen scenes has a title that starts with `Scenes:` and is not a full check. The summary of a run lists its scenes. It does not run on PRs by itself; [Checks](../AGENTS.md#checks) says when to start it. A failed scene's log and pictures are in the run's artifacts. The file pins the Orca version and its checksum, and says how to update them |
| `scripts/docs.mjs`, `scripts/docs-parts.mjs` | Bring the README and this file up to date: the generated blocks from `orca-plugin.json` and `mcp/tools.ts`, and the README's images. `--check` fails while something is out of date, a link is broken or an image is unused ([README and images](#readme-and-images)) |
| `.github/workflows/jail.yml` | Real runs of a project's code in the sandbox, on a Mac and on Linux, beside programs that must stay alive, also with one part of the sandbox broken on purpose. Start it by hand (`gh workflow run jail.yml --ref <branch>`) when `src/jail.ts`, `src/screen-maker.ts` or `endsGroup` changes. These tests refuse to run on a person's computer. Every other test that ends a process or a group (`hostedTest` in `src/test-jail.ts`) runs in the full check on GitHub, also with chosen scenes; elsewhere both kinds are reported as skipped (`src/hosted.mjs`). `scripts/hosted.test.mjs` fails for a test that names a way to end one without saying so |
| `assets/` | The plugin icon, the images of the plugin's Orca page (drawn by `scripts/docs.mjs`), and the README's composed pictures in `assets/readme/` (committed by hand) |
| `scripts/shots/` | Dev only: screenshot harness for the real editor in headless Chrome ([Screenshots without Orca](#screenshots-without-orca)); not loaded by the plugin |
| `examples/sample.orcareview` | A v4 review: header, 8 findings in all four action sections plus one pre-existing, a rule basis, a decide finding with options, a re-decide, a suggested edit, a fix with hunk notes |
| `examples/sample-en.orcareview` | The same review with its findings in English; the plugin page's images |
| `src/fixtures/v3.orcareview` | The v3 sample kept as is, to check old files open unchanged |
| `examples/sample-30.orcareview` | 30 findings (blocking 2, warning 8, nit 15, info 5), 13 files, Korean `shortTitle`s, one 3-place same-cause group |

## Languages

The UI follows Orca's language (`orca.locale`): English, 한국어, 日本語, 简体中文, Español, Français, Português (Brasil); anything else (including Traditional Chinese) falls back to English, as Orca does. The Korean texts quoted in this README are the Korean UI.

- `src/i18n/en.ts` is the source catalog; `ko`, `ja`, `zh`, `es`, `fr`, `pt` translate every key. Messages use `{name}` placeholders and ICU-like `{n, plural, one {…} other {…}}` / `{x, select, …}` (`Intl.PluralRules`, no dependency). `src/i18n.ts` holds `t`, `setLocale` and `format`.
- Korean follows `design/copy-v1.md`; severity labels come from the review's scale. The other five catalogs are **machine-drafted** and not yet reviewed by native speakers; `src/i18n/GLOSSARY.md` fixes the terms per language.
- Worker and engine messages cross to the editor as codes (`coded(key, params)`), never as finished text, so nothing compares UI strings; the editor renders them in its current language.
- The director, explainer and investigator prompts name the person's language; the MCP tool descriptions tell the review agent to write claims, notes and answers in the user's language.
- Orca sets `orca.locale` only when the frame starts and sends no change event, so the editor re-reads it on focus, on theme change and every 2 s; an open review switches language within that time.
- Tests: every catalog has every key with the same placeholders, plurals format per locale, a runtime switch, and lint tests that fail on Korean/CJK literals or English labels written straight into the UI code (`// i18n-exempt` marks the few data patterns).

## Where data lives

- **The `.orcareview` document** holds everything shared with the agent: findings, diff, decisions, threads, notes, fixes, status.
- **`<workspace>/.orca/reviews/<branch>.<hash>.decisions.json`** records submitted dismissals and option choices with the commit and time of each decision. The branch name is escaped and hashed to keep lookalike names separate. The newest decision or dated take-back for a review's finding wins within its ledger, including between copies of the review. An undated take-back leaves the stored decision intact.
  - A review's `branch` names its ledger. `HEAD` means detached HEAD. For older reviews, submission saves either the branch named by the head or the sole local branch that holds its commit. If the branch is unknown, submission warns and the decisions are not recorded.
  - A review reads decisions from its own ledger. An earlier round named by `previous` or `previousPath` can supply finding IDs; when only `previousPath` is passed, the new review stores the earlier round's ID or file name.
  - Read failures appear in `warnings` and affected findings stay visible. Verdict migrates old `refs/heads/`-prefixed ledgers once to the current branch when no branch has that exact name.
  - A ledger or review file that git tracks counts too. A finding left out for a decision such a file has as git holds it is listed in the review's `leftOut`, and the line under the header says how many there are and in which file the decision came with the branch; a press lists their titles and places. The ledger entry keeps that file as `tracked`. The person's own untracked decisions leave findings out without a word.
  - For finding ID continuity after making a branch from detached HEAD, name the earlier round.
  - A renamed branch leaves its ledger under the former name.
- **Saving from several processes.** The worker and every agent session's MCP server write the same reviews and ledgers. Each write replaces a file only while it still holds what the writer read, under a lock between processes (`writeOver` in `src/ask-reply.ts`). If the file changed meanwhile, the change is made again on the new text.
  - The lock is a hidden folder beside the file, `.<file name>.lock`, there for a few milliseconds. One left by a crash is removed by the next save after 2 seconds. A holder that was only slow then writes nothing and tries again. A crash just before the lock is taken can leave a hidden copy, `.<file name>.<id>.tmp`, which nothing removes.
  - A save is tried up to 20 times while the file keeps changing, and each try waits up to 5 seconds for the lock, so with many writers one save can take longer than that. When a try gets no lock, or the tries run out, the save fails and says that nothing was saved. Submitted decisions then go back into the tab.
  - Only Verdict's own writers take the lock. Orca saving the tab, another program, or an agent session started before an update that brought the lock can still overwrite, or be overwritten by, a save in the same few milliseconds.
- **File rights.** Verdict writes reviews, ledgers, replies and backups for their owner only (mode 600; Windows keeps its own rights). An older file gets this at its next write.
- **`orca.storage`** (`storage:own`) holds per-person view state: the review-wide diff layout (`diffMode`), focus view (`focusMode`) and the folding of formatting changes (`foldForms`: `off`, `lines` or `code`; `hideForms`: hidden instead, whatever `foldForms` says; `formKindsOff`: the kinds that are off) and whether a clicked line says who last changed it (`lineNotes`) across reviews, and per review the per-file layout overrides, list collapsed, last focused finding, whether no card was open (`closed`), the waiting fixes already shown (`fixShown`: a return goes to one that was not shown, only when none already shown still waits; its file stays open without changing `folds` until the fix is judged), finding-free files already opened and the folded files (`folds`: for the newest 1,000 files, a short hash of the path with the last Viewed state, the person's own choice and a hash of the diff they were about). Files are kept as short hashes of their paths, as Orca refuses a frame message over 64 KiB. When a review's state is still too large for one, it is saved without the reading order, which is made again.
- **Drafts** in an agent review include questions (including walkthrough questions), comments, dismiss notes and boxes set aside. They are saved only on this machine, in Verdict's `orca.storage`, within 200 ms while you type and on page hide. Verdict keeps drafts out of the review document and checkout. A draft belongs to its workspace, review file, review and finding or dismiss targets. Reopening a review restores matching boxes without moving focus or sending text. If the original finding no longer matches or the box already holds different text, the saved draft is available to copy or discard. Verdict saves drafts that have text, including any code quoted with it. The usual rules still apply for boxes you set aside. Reopen a dismiss note with **D**, and return to the walkthrough step for a question written there. Verdict starts saving after the review tab is matched to its file. Sending, cancelling or discarding a box clears its draft.
- Draft records expire 14 days after the last accepted save and are removed when the draft store is next opened. Each record has a 48 KiB limit, including the box's location and quote. When a draft exceeds that limit or Orca refuses a write, the tab reports the failure and retains what you typed while it is open. If there is an earlier saved draft, that copy remains available. Orca caps the entire plugin store at 1,024 keys and 5 MiB.
- **Old records make room.** Orca refuses every write past those caps. Before that, at three quarters of either one, Verdict removes the records of the reviews not used for longest, down to half (`src/storage.ts`).
  - All records of one review go together: `view:`, `view-migrated:`, `cost:`, `seen:`, `cursor-start:` and `card-height:`. What it shares goes with it unless another review names it: `pr-start:`, `review-order-v1:`, `changed-behavior:` and `skills:`. A shared record that no review names goes only when no review may go any more and storage is still above half.
  - `used:<review id>` holds when a review was last open in a tab, its files and those shared records. It is written when a tab opens the review and by an open tab, at most once an hour. Records from before it have no time: their reviews go first, in the order they were made. Their shared records do not say whose they are, so a cached reading order or changed behavior of an open review can be among those that go in the end; the next open asks the model again.
  - A review stays when it was used within a day, is in one of the 20 tabs used last, has an unsent text or a question card, or waits for an agent or a running skill. A review not opened since `used:` records exist has no known file, so a question that waits only in its file does not hold its records; the question itself is in the file and stays. Orca does not tell which tabs are open, so a tab left behind for longer than all of that can lose its reading place, seen files and costs. The review file never changes.
  - Drafts, unsent submissions, approved PR edits and settings are never removed to make room.
  - The check runs when the worker starts, when a tab opens a new review and when Orca refuses a write, which is then tried once more. If nothing may go, the review tab says once that storage is full.
- **Approved PR edits**: `change-send:` records keep each approval, so an edit is never sent twice, and `change-desk:` records keep the question cards that hold a proposal, so they are back after a restart. Both are removed after 30 days.
- **Replies** to your questions, edit proposals and their results stay on this computer, in `~/.verdict/replies/`, for 30 days.
- **Before and after images** made with Storybook stay in `~/.verdict/screens/`, up to 200 MB, until you have not looked at them for 14 days.
- **Settings** (`settings:own`): the [settings table](#settings) below.
- The cursor also keeps in `orca.storage`: `cursor.tutorial` (`done`; `skipped`, saved when the guide first starts and kept if it is left before its last step; `told`, after the one later pointer to View settings), `cursor.tagSeen` and `director.prWarm` (the start order and hunk summaries of the newest 30 review diffs). The reviews folder is fixed at `<workspace>/.orca/reviews/` because the MCP server cannot read plugin settings and its path checks depend on it.
- `cursor.use` is the [cursor's usage record](#usage-record), one key for the whole computer.
- When Verdict writes a review or the ledger, or opens a review under `.orca/reviews/`, in a git workspace where that folder is not ignored yet, it appends `.orca/reviews/` (prefixed with the workspace's path below the repo's top) to the repo's local exclude (`git rev-parse --git-path info/exclude`, shared by its worktrees; never `.gitignore`). It does this once per workspace per run. Review files then do not count as uncommitted; Orca's delete-workspace dialog lists them as local-only instead. A failure is logged and retried on the next write or open.

### Settings

Under Settings → Plugins → Verdict; the worker and editor read them with `settings.get`.

<!-- generated:settings (scripts/docs.mjs; do not edit) -->

| Setting | Default | Values | What it does |
| --- | --- | --- | --- |
| `defaultDiffMode` | `unified` | `unified`, `split` | **Default diff layout.** How files open before you switch one. |
| `screenPictures` | `press` | `press`, `automatic` | **Before/after images.** Verdict can make images of a changed screen with the project's Storybook. Automatically runs the pull request's code on this computer without asking, in a sandbox; on macOS, a process that leaves the run on purpose can stay after it, in the sandbox and without a network. Only a pull request opened from GitHub runs automatically; one from a fork, and any other review, always asks first. Images already in the pull request show either way. |
| `cursorLevel` | `active` | `off`, `quiet`, `normal`, `active` | **Agent cursor: guidance level.** Detailed (default) gives the most guidance. If it feels too busy, choose Minimal or Off for Cursor guide in View settings (the gear in the header). |
| `cursorDrag` | `true` | boolean | **Agent cursor: selection explanations.** Shows an explanation beside the code you drag over. When this is off, the buttons beside the selection still appear. Uses AI. |
| `cursorNames` | `true` | boolean | **Agent cursor: usages and definition.** Double-click a name to highlight its usages, or click a changed value to see it before and after. Points to the definition only when selection explanations are off. |
| `cursorAnswers` | `true` | boolean | **Agent cursor: answer bubbles.** Shows a waiting indicator at the line you asked about, then opens the answer in a bubble if its card is off screen. When this is off, the answer stays unread in its card. |
| `cursorEvidence` | `true` | boolean | **Agent cursor: evidence location.** Highlights the lines a finding is about, and shows which way to go when they are off screen. |
| `cursorSummary` | `true` | boolean | **Agent cursor: change summaries.** Summarizes a change in one line when you pause on it. Also points out risks and missing tests. Uses AI. |
| `cursorNext` | `true` | boolean | **Agent cursor: next location.** Suggests where to start the review and where to go after each decision. Uses AI. |
| `changedBehavior` | `true` | boolean | **Changed behavior.** AI reads the pull request diff and points out up to three easy-to-miss behavior changes. It can miss important changes and some sentences may not be useful. Each pull request uses your own Claude login and tokens. On by default; turn it off here to stop it. |
| `cursorUse` | `true` | boolean | **Agent cursor: usage record.** Counts how often each kind of cue is shown, used, closed or ignored, and how long it took to use it. Stored only on this computer, for 30 days, without code, file names or text. Turning this off deletes the record. |
| `cursorColor` | `purple` | `purple`, `blue`, `teal`, `green`, `amber`, `orange`, `pink`, `accent` | **Agent cursor: color.** The cursor's color (its labels, rings and highlighter). Theme accent follows Orca's accent color. Every choice keeps its words readable in light and dark themes. Also in View settings (the gear in the header). |
| `agentRunner` | `auto` | `auto`, `claude`, `codex` | **Agent for the plugin's own calls.** Which agent CLI runs explain and check on the spot, and changes the sidebar's filters in words. Auto = the agent that wrote the review when it is claude or codex, else claude; for the filters claude, or codex when claude is not found. The cursor's director always runs on claude. |
| `directorModel` | `recommended` | string | **Agent cursor: director model.** The model that decides what the cursor shows (always on claude: codex is too slow for it). "recommended" = each agent's recommended model: claude claude-haiku-5-5; codex its own default model. Type a model name to override. |
| `directorEffort` | `low` | `low`, `medium`, `high` | **Agent cursor: director effort.** Reasoning effort for each cue plan. Low keeps the first cue near 1 s. |
| `explainModel` | `recommended` | string | **Explain on the spot: model.** The model that explains a finding on the spot with walkthrough steps, and changes the sidebar's filters in words. "recommended" = each agent's recommended model: claude claude-sonnet-5-5; codex its own default model. Type a model name to override. |
| `explainEffort` | `low` | `low`, `medium`, `high` | **Explain on the spot: effort.** Reasoning effort for on-the-spot explanations. Low keeps the first step near 2 s. |
| `investigateModel` | `recommended` | string | **Check on the spot: model.** The model that runs a check you hand over in the ask box, in the review's workspace, read-only. "recommended" = each agent's recommended model: claude claude-sonnet-5-5; codex its own default model. Type a model name to override. |
| `investigateEffort` | `medium` | `low`, `medium`, `high` | **Check on the spot: effort.** Reasoning effort for checks. Each check stops after 3 minutes. |
| `directorCliPath` | empty | string | **claude CLI path.** Leave empty to find `claude` on PATH, then ~/.local/bin, ~/.claude/local, /opt/homebrew/bin and /usr/local/bin. Used by every claude call (cursor, explain, check). |
| `codexCliPath` | empty | string | **codex CLI path.** Leave empty to find `codex` on PATH, then ~/.local/bin, /opt/homebrew/bin and /usr/local/bin. |
| `fixAgent` | empty | string | **Agent to open.** Orca agent ID for new Verdict sessions. Leave empty to use Orca’s default, or choose an agent and model in the review header. |
| `autoOpenPr` | `true` | boolean | **Open the PR's review in a new workspace.** When Orca creates a workspace whose branch heads an open GitHub PR (for example its worktree palette's create from a PR), Verdict opens that PR's review in it, without switching to it. |
| `directorTrace` | `false` | boolean | **Agent cursor: record director traces.** Writes each director call (event in, plan out, latency) to ~/.verdict/traces/director-&lt;workspace>-&lt;time>.json, outside your checkouts, for tuning. Kept for 30 days. |
| `keyNextFinding` | `J` | string | **Key: Next finding.** In the Files tab, the next file. A letter or symbol, alone or with Shift, Cmd, Ctrl or Alt: J, ?, Shift+J, Cmd+Shift+K. Type none for no key; an empty box goes back to the default. This holds for every key below. Keys Orca uses itself, such as Cmd+B, never reach the review. |
| `keyPreviousFinding` | `K` | string | **Key: Previous finding.** In the Files tab, the previous file. |
| `keyNextFile` | `Shift+J` | string | **Key: Next file.** |
| `keyPreviousFile` | `Shift+K` | string | **Key: Previous file.** |
| `keyAccept` | `A` | string | **Key: Accept.** On a new fix: the fix is right. |
| `keyDismiss` | `D` | string | **Key: Dismiss.** |
| `keyComment` | `C` | string | **Key: Comment.** |
| `keyUndo` | `U` | string | **Key: Undo.** Undoes the last decision. |
| `keyNextNew` | `N` | string | **Key: Next new.** The next thing new since you last looked. |
| `keyFixAgain` | `R` | string | **Key: Fix again.** On a new fix: sends the finding back to the agent. |
| `keySelect` | `X` | string | **Key: Select.** Adds the finding to a selection. |
| `keyLayout` | `S` | string | **Key: Unified / split.** For the whole review. |
| `keyFileLayout` | `Shift+S` | string | **Key: Unified / split, this file.** |
| `keyList` | `B` | string | **Key: Fold or open the list.** |
| `keyFocusView` | `F` | string | **Key: Focus view.** |
| `keyOpenFile` | `O` | string | **Key: Open file.** Opens the file in Orca's editor. |
| `keyExplain` | `E` | string | **Key: Step-by-step.** |
| `keyAsk` | `?` | string | **Key: Ask.** |
| `keyLineHistory` | `T` | string | **Key: Line history.** The commits that changed the selected lines. |
| `keyMarks` | `M` | string | **Key: Explanations.** Dots, highlight or off. |
| `keyGuide` | `H` | string | **Key: Show the guide again.** |
| `keyGuideLevel` | `L` | string | **Key: Cursor guide.** Changes the guidance level. |
| `keyViewed` | `V` | string | **Key: Viewed.** Marks the file viewed on a GitHub pull request. |

<!-- /generated:settings -->

## Using it

Open any `.orcareview` file, or run **Verdict: open latest review** (also the status bar item). When the newest `_workspace/code-review/<target>/10_report.json` (self-review) is newer than the newest review, open latest imports it into `.orca/reviews/self-review-<target>-<fingerprint>-<head>.orcareview` and opens it. Only the same report reuses that file (the fingerprint is a SHA-256 of the target and its files' names and texts): one that changed becomes a new review beside it. An import that fails (another schema and Markdown that cannot be read too) is said on the status item with its reason; the next click opens the newest review instead. When git tracks one of the self-review's files, the item's tooltip says that it came with the branch, and goes on saying so with the progress of the review made from it until the worker restarts. A self-review whose folder name has control characters or more than 200 characters is passed over. The header and the status bar item show `2/7 판단 · blocking 1 남음` (the count is the scale's critical-tone levels; a scale without one shows only `2/7 판단`).

| Key | Action |
| --- | --- |
| `J` / `K` | Next / previous finding (list order: the review's scale by rank, e.g. blocking > warning > nit > info, then file order) |
| `⇧J` / `⇧K` | Next / previous file. On one with nothing undecided no finding is current: `X` and `C` do nothing there, the keys that decide and `E` first go back to the finding before it, and `J` / `K` go on from it |
| `A` | Accept, then jump to the next undecided finding. After the last one its card closes, the focus goes to **리뷰 완료**, and the bar says the next step until you finish. On a `×N` row it takes the whole group. Every key that decides (`A`, `D`, `R`, the number of an option, a dismiss reason) and `E` act only when the finding has the grey outline: from another box (a thread, a changed-behavior note) the first press only goes back to the finding, and the bar says to press again when the key does something there. `R` or a number that would do nothing there leaves the page where it is, unless the finding's file is folded: that opens first. In a finding's own walkthrough `A` and `D` act on that finding at once, and only on it, not its `×N` group; in one that follows an answer the keys that decide first go back |
| `↑` / `↓` on the card resize handle | Change this finding's remembered height by 24 px. Enter or a double-click restores automatic sizing for the card. |
| `D` then `1` / `2` / `3` | Dismiss: the card's footer turns into the reasons (false positive / intended behaviour / out of scope). Optional text goes in the field in the bottom bar |
| `C` | 댓글: one box in the card for a question or a note (the agent tells which). `⌘↵` 남기기: left for the agent, the finding stays yours. `⇧⌘↵` 에이전트에게 전달: the finding stays in its place with a `⋯ 에이전트 답변 대기` badge (still counted as not decided); when the agent answers it gets `새 답변` and moves to the top of its section. `Esc` cancels. Written at once. With the keyboard in the code (`Tab`, the arrow keys, Home, End or Page keys, no click since; its caret shows), `C` opens what the gutter's `+` opens, on the caret's line or the selected lines, and `Esc` goes back to the line |
| `U` | Undo the last decision or fix verdict. If its card is hidden, the first press opens the card. For a group, each press undoes the findings shown. |
| `N` | Next thing new since you last looked (the bar below the header) |
| `A` / `R` on a new fix | 수정 확인 (the fix is right) / 다시 수정 요청 (the finding goes back to the agent with the next hand-off) |
| `X` | Add the current finding to a selection; `A` / `D` then apply to all of it, or in a walkthrough to its finding only |
| `S` | Unified / split for the whole review (also in View settings) |
| `⇧S` | Override just the current file (key only) |
| `B` | Fold / open the list on the left (also `≡` in the header) |
| `F` | Focus view on/off: dims other hunks and folds unchanged stretches with Monaco's hidden regions; lines with a finding or note and rows of [formatting changes](#formatting-changes) stay shown (off by default; also in Editor settings) |
| `O` | Open the current file in Orca's editor (also each file's `↗ 파일 열기`, and the one in the window a definition opens) |
| `E` | Follow the explanation: the diff becomes the whole file of each step, its lines lit and its note under them. `Space` / `→` next, `←` back, `Esc` back to the diff; "이해됐어요" at the last step |
| `⌘`+click or `F12` on a name (`Ctrl`+click on Windows and Linux) | Go to its [definition](#definitions-and-usages); on the definition itself, peek at its usages |
| `⇧F12` / `⌥F12` on a name | Peek at its usages / at its definition, without leaving |
| `F4` / `⇧F4` in the peek | Go to the next / previous place, the peek with it |
| `⌃-` / `⌃⇧-` (`Alt+←` / `Alt+→` on Windows and Linux) | After a jump: back / forward one step. In the file a jump opened, `Esc` returns to the line where the first jump started |
| `?` | 묻기: a text box that grows to a few lines (⌘↵ sends, ↵ is a new line, ↵ in an empty box = more detail, as the hint under it says), "이 지적에 대해 묻거나 확인을 맡기세요" in the card, "이 단계에 대해 …" in the walkthrough (the answer attaches to the step on screen), with chips 1 왜 문제인지 · 2 어떤 경로로 터지는지 · 3 어떻게 고치는지. Explained or checked on the spot (below) |
| `T` on selected code or a clicked line | The [line history](#line-history): the commits that changed these lines, under them |
| `M` | Cycle Explanations through dots (default), highlight and off (also in Editor settings) |
| `H` | Replay the agent cursor tutorial (also in View settings) |
| `L` | Cycle the agent cursor's guidance level: Off, Minimal (`quiet`), Normal, Detailed (`active`) (also in View settings, with the cursor's color) |
| `⌘↵` | Finish: summary, then **에이전트에게 전달** (marks every decision `submitted`, status `submitted`). It is the main button also with files left unopened; while a finding is undecided, the main button jumps to that finding. `⌘↵` or `Enter` presses the main button, and a held key does not |

### Changing keys

The letters and `?` in the table are defaults. A change applies at once in open reviews, to the keys, the buttons, the tooltips and the guide.

Choose **Change shortcuts…** (`단축키 바꾸기…`) in View settings. The window lists every action in groups, with a search by name or key. Press an action's key, then the new one: it is saved at once.

- **While it waits for a key,** `Esc` or a click elsewhere cancels, and a modifier alone does nothing. No review key acts while the window is open.
- **A key that another action uses,** or one that is not changeable, is not saved. The row says why and waits for another key.
- **With Hangul or another non-Latin script on,** the key's place counts: the `ㅁ` key gives `A`. The single letters still work in a review only with Latin input on.
- **`↺`** goes back to the default key and **`×`** leaves the action without one. **Reset all** resets every changed key after a second press.
- **If Orca can't save a key,** the row says so and shows the key that works.

Each action also has a `Key: …` setting under Settings → Plugins → Verdict, which holds the same key as text:

- **What to type:** one letter or symbol (`A`, `?`), or a key with Shift, Cmd, Ctrl or Alt (`Shift+J`, `Cmd+Shift+K`, `Alt+Slash`). `F1` to `F24` work too. Case and spaces do not matter. `Cmd` is Ctrl on Windows and Linux. Type the letter in Latin script: `ㅁ` is not read as `A`. Symbols with Shift, Cmd, Ctrl or Alt follow the US keyboard. A symbol your keyboard types with AltGr or Option, such as `[` on a German one, does not work as a key.
- **When Orca does not answer** (it limits how often a plugin may ask), Verdict keeps the last keys it read and asks again. A review that has read none yet has no letter keys until Orca answers; its buttons work.
- **No key:** type `none`. An empty box, or one with only spaces, means the default.
- **A text Verdict cannot use** leaves the default key working: one it cannot read, or a key that is not changeable. Orca's settings show no error for it; View settings and the shortcuts window say which one.
- **Two actions on one key:** a key you chose wins over a default. Of two you chose, the first in the settings list keeps it. The other action has no key, and View settings says why.
- **Shift and a letter** does what the letter does, unless an action has that Shift key. With `Shift+J` moved elsewhere, `⇧J` is `J`.
- **Not changeable:** `Esc`, `Tab`, `Enter`, `Space`, the arrows, `1`–`9`, `⌘↵`, `⇧⌘↵`, and the keys for [definitions and usages](#definitions-and-usages): `F12`, `⇧F12`, `⌥F12`, `F4`, `⇧F4`, and on macOS `⌃-` and `⌃⇧-`.
- Keys that Orca uses itself, such as `Cmd+B` and `Cmd+P`, never reach the review.

**View settings** (`보기 설정`) is the gear at the right end of the header. Its menu holds Unified / Split, **Editor settings…**, Cursor guide (each level with what it does), the cursor's color and **Show the guide again**. **Change shortcuts…** opens the window for [changing keys](#changing-keys); below it the menu says which actions lost their key and which settings can't be used. A change applies at once and the menu stays open; `S`, `F`, `M`, `L` and `H` work in it too. `Esc` or a press outside closes it.

**Verdict: finish review…** opens the summary when one review has recently reported from the current workspace. With several candidates, use the finish button in the review you want. If there are none, the status item points to **Verdict: open latest review**. It opens nothing while the dialog that submits to GitHub or merges is open.

While a review opens or its tab comes back, `준비 중: 리뷰 파일, GitHub, 에이전트` at the bottom bar's right names what the start still waits for: the tab's bind to its file, the PR's first read and the first look for the agent session. It shows after 400 ms, each name goes with its answer or failure, and later reads never bring it back. At 720 px or less only the spinner shows. Buttons that need what is still awaited refuse a press at once and look disabled while the sign shows, keeping the focus: the agent button with its ▾ and the skills menu's button that opens the agent until that first look ends or a question found its session; **Viewed** in a file's header and in the list, reply, resolve, saving an edit, delete and the review dialog's send and discard, drawn from the kept copy, until the PR's first read ends. An answer or a failure turns them on again.

While an agent works on the order made from [REVIEW.md](#reviewmd), the same place also names `리뷰 순서`, after 400 ms of its own. The worker says when a call really starts (`review.ordering`), so there is no name without a `REVIEW.md`, for stored rules and a stored order, with the cursor off or while a failed call is held back. It covers reading the rules, waiting to put late ones in until the diff is at rest, and the refinement that gets the text too, and goes with the last answer, a failure or a timeout. This can take up to 20 seconds per call. Nothing is turned off for it: the review can be read meanwhile.

The open card reads top to bottom: title, a muted meta line (severity dot, `file:line`, status as `✓ 수락함` / `◐ 수정됨 · a1b2c3d`), the claim (3 lines, `더 보기`), the step chain, `▸ 제안된 변경 (N줄)`, then a footer with one sentence of what to do and the buttons (`설명 따라가기 E`, `수락 A`, `기각 D`, `댓글 C`, all the same weight; `C` opens the comment box inside the card). The bottom bar keeps the key legend and `지금까지 보내기 ⌘↵`, filled only when nothing is left.

If the review already includes the step’s changes, the walkthrough shows them while it reads the whole file. If that read fails, the changes stay visible with a retry button.

In the walkthrough, the previous line briefly stays marked while the next step lights up. The editor scrolls when the next line is outside the viewport. Within the same file, the agent cursor stays visible and moves with the scroll toward the next step. When the step opens another file, the header shows both file names and the step number, and the Files tab highlights the new file. With reduced motion, the marks and file names still appear.

If an update waits while you compose text, your next decision or undo draws the update and asks you to press again. A send can continue when the same box is still there. Saving an edit does so only while the comment on GitHub is still the one you saw, as it replaces the whole comment. Text whose box is gone stays under **Unsent text**. An agent question with an unknown send result stays there until the saved question appears. Two icon buttons at the end of selected code, **Comment** and **Ask the agent** (`?`), open a GitHub comment or a question; without GitHub only the second shows. The same pair in a file's header is about the whole file; a file outside the change has only the question. Its box and answer sit right under the header, and the agent gets the path and what the review changes in the file, not the file's text. Each keeps its own draft and `⌘↵` sends the action that opened it. Only the newest selection has the buttons. One question box about a finding, selected code or a file is open at a time: the other steps aside and keeps its text. In a PR review, `C` also opens a GitHub comment on the finding. In an empty comment about a finding, `Tab` inserts the suggestion and `Esc` hides it. Type to write your own comment, or clear the text to see the suggestion again.

The list on the left shows the big count of findings not decided (handed-over ones included) with `에이전트 답변 대기 n · 판정 완료 n` under it, then one section per scale level in rank order (e.g. blocking, warning, then nit and info). A `batch` level (e.g. nit, info) lists its rows like the others and is headed by one line that says what it does and for how many: `15개 모두 수락` / `15개 모두 기각…` (the dismiss asks for one reason for all of them in the card; `U` undoes the findings shown; findings waiting on the agent are left out). Then one collapsed 판정 완료 line, and last 지적 없는 파일 k개 (folded, one row per file). Opening such a file (its row, or expanding its section in the diff) marks it seen; the bottom line counts them: `지적 없는 파일 2/6 봄`.

Drag a finding card's bottom edge to change its height for this review. Double-click the edge to restore automatic height.

Decisions are written to the document as you make them. Orca keeps custom-editor edits in the tab until you save (`⌘S`), so save to let the agent read comments before you finish.

The agent uses the decision ledger and writes a review in `.orca/reviews/`. It can also bring in an existing self-review or Claude Code review. See [the MCP review loop](#for-agents-the-review-loop).

When you are elsewhere in Orca, a desktop notification tells you when the agent answers, attaches a fix or completes a review round.

Use the arrow beside **Open agent** to pick the agent for questions, fixes and review jobs. Choose a model and effort when Orca offers them. A press on an agent or a model opens it at once, and the button says so until Orca has started it; if it could not, the reason stands beside the button and whole in the menu, and a press on the button tries again. With another agent attached, the one chosen opens new, and from then on it gets this review’s questions and decisions while its terminal is open; the other stays in its terminal and can still answer. Choose that one again while it is open, by its model or as **Default**, and it is attached again instead of a new one. A choice made while an agent is on its way is kept for the next new one. A model opens with the effort last chosen for it, which stands beside its name, else with its default; it is set where the menu opens again. You can browse the list before checking out a PR. The chip focuses an agent already running in the workspace. With no agent chosen, a new session opens Orca’s default: Verdict waits for Orca to name it, and opens nothing if that fails.

A question box starts with the icon of the agent that gets the question, where a comment box has the GitHub mark: the running session's, else that of the closed session the question reopens, else the chosen agent's. The place stays empty until that is known, and for a question about a finding that a background call answers: one without a session, or one that asks for a check.

**Review skills** in the header runs the review skills your agent session has, such as `code-review`, and puts their findings into the open review. The review shows when findings are being imported and why an import failed. A skill that ended without a finding says **No findings** on its chip, and the agent's verdict and what it could not check stand in the review's header. With several skills, the header shows the pressed chip's lines, else those of the last skill that left any. The chip keeps its plain check mark when Verdict cannot be sure: findings came without the skill's name, were dropped or refused, or an import failed.

If an open review gets behind the file on disk, **Reload from disk** opens the current version and keeps the previous tab contents in a draft file when they differ.
Unsent questions, comments and dismiss notes stay on this computer. When you reopen the same agent review file, matching boxes return and other drafts are available to copy or discard. If you leave a tab before a submission finishes saving, Verdict can restore its edits when you reopen the same review file and offers anything it cannot safely restore as text to copy or discard.

### Before and after images

A changed PNG, JPEG, GIF or WebP file shows both sides under its header. A new or deleted one has one side and says so. A UI file (`.tsx`, `.jsx`, `.vue`, `.svelte`) whose snapshot images changed in the same review has the button **이미지 n** (Images) in its header. It opens the same box above the code, with **‹** and **›** for the next image. The box stays open, on the same image and view, when you come back.

- **나란히** (Side by side) shows both at one scale, also when their sizes differ. **밀어 보기** (Swipe) puts one over the other; drag the line, or move it with `←` and `→`. **바뀐 곳** (Changes) outlines the changed areas on the image after the change. For PNG and GIF every changed pixel counts; for JPEG and WebP small color changes are left out, as saving one again changes it everywhere. Of an image that moves only the first frame is compared. Where nothing was found, the box says which of these was left out.
- **넓게 보기** (Open wide) shows the box over the code, up to each image's own size; `Esc` goes back.
- An image is read from the checkout, or through `gh` from GitHub, when its box comes near the screen; those of a UI file only once its button is pressed. Files over 5 MiB, images over 50 million pixels, SVG files and Git LFS pointers are not shown as images. The clear parts of an image stand on a light checkerboard, in both themes. With reduced motion on, an animated image stands on its first frame.

An image goes with a UI file only when the folder and the name say so. In every case below, the test is `Button.test`, `.spec`, `.stories` or `.story` for `Button.tsx`, in the same folder or in its `__tests__`:

| Tool | Image |
| --- | --- |
| Playwright | `Button.spec.tsx-snapshots/primary-chromium-linux.png` |
| Vitest | `__screenshots__/Button.test.tsx/primary-chromium-linux.png` |
| Jest (`jest-image-snapshot`) | `__image_snapshots__/button-test-tsx-primary-1-snap.png` |
| Storybook test runner | `__snapshots__/ui-button--primary.png`, where the story's title is the file's path below the folder that holds `__snapshots__` (without `src`, `app` or `lib`) |

A name that fits two UI files, or a snapshot elsewhere (an `e2e` folder), goes with none: that image shows only under its own header.

#### Images made with Storybook

A changed UI file that has a story, or that a story in the same folder imports, has the button **전후 이미지 만들기** (Make before/after images). It writes both commits to work folders under `~/.verdict/screens`, installs the packages, builds the Storybook that holds the story and photographs each story twice per commit with a browser that is already on the computer. A story whose two images of one commit differ is marked **실행마다 다른 결과** (Varies between runs) and is not shown as changed. Your checkout, branch and `node_modules` are not touched. One run makes the images of up to 60 stories, for all changed files of that Storybook together; those of the file whose button you pressed come first. A run replaces the images of the one before. Code of the pull request can change both images: they are no proof against someone who wants to deceive you. An image shows the whole page up to 4,000 px high. What is below that, or inside an area of the page that scrolls by itself, is cut off.

- **What it needs:** macOS, or Linux with bubblewrap (`bwrap`); Node.js; Chrome, Edge, Brave or Chromium; Storybook 7 or newer; a lockfile of npm, Yarn or pnpm; for Yarn and pnpm also Corepack (`npm install -g corepack`; Node.js 25 and later come without it), unless the packages are copied from a checkout. Bun does not work yet. Verdict installs none of them and says which is missing. Ubuntu 24.04 allows bubblewrap only with an AppArmor profile for it.
- **When it runs:** the button shows what will happen and asks. With the setting **Before/after images** on **Automatically when a review opens**, it starts without asking for a pull request opened from GitHub. A pull request from a fork always asks, and so does any other review. Automatic runs never use install scripts; the button does when the build fails without them.
- **What the code can reach:** its work folder, which is a new one for each run, the system's programs, and of Node.js only its own files (Homebrew's Node.js: Homebrew's programs and libraries). It gets none of your environment variables, tokens, keychain or `.npmrc`. The build has no network. An install has one: on macOS only port 443 of other computers, through a proxy in Verdict that closes with the step; on Linux the computer's own network, with the servers that run on it and Linux's abstract sockets: where an X server listens on one and lets your user in, the code can read keys and type. (A proxy through a socket in the work folder is to replace that network later.) Whatever is in the work folder can be sent out during an install: **the source code of the pull request, and packages copied from your checkout.** Packages of a private registry cannot be installed, but those of a checkout on this computer with the same lockfile are copied, if they were installed after that lockfile last changed. A link in a checkout is followed only to the same packages of another checkout of the repository. Your git filters and hooks do not run, so a file that git-crypt keeps stays encrypted.
- **What ends it:** Stop, 20 minutes, or 4 GB of memory. Verdict ends the process group it started and nothing else. On Linux everything the code started ends with it. **On macOS a process that leaves that group on purpose can stay** until it ends itself or you log out. It is still in the sandbox and has no network. The system ends it after an hour of processor time, unless it guards itself against that. If Verdict itself ends in the middle, the build on macOS goes on to its end.
- **What is kept:** the images of a pair of commits, for 14 days after you last looked and up to 200 MB in all. The work folders are removed after each run, or at the next start. Nothing limits how much of the disk the code fills until then.

Not covered: Windows; Git LFS files (they stay pointers); a Storybook that needs another package of the repository built first. No button shows for a component whose story is in another folder (`stories/`), imports it from the folder itself (`from '.'`), or belongs to the Storybook of another package (`apps/docs` for `packages/ui`). The memory of a process that left the group is not counted.

### Definitions and usages

This works as in VSCode, with the parts of Monaco that VSCode uses. Hold `⌘` (`Ctrl` on Windows and Linux) and the name under the pointer becomes a link. The link also shows the definition when an earlier search has already loaded the code for it, and never starts a search for that. Resting on a name does start one, [for its type](#type-on-hover). `F12`, `⇧F12` and `⌥F12` act on the name you last clicked. On macOS, `Ctrl`+click stays the context menu.

- One definition: Verdict goes to it, in the diff when its line is shown there, else in the whole file at the reviewed commit. Several (overloads, merged declarations) open in the peek. A name the file itself declares is found there by its scope alone, also when its type comes from a package that isn't installed. When it can't be told what an import leads to, its import line is the answer. None: a message at the name says why, until the next key.
- `↗ 파일 열기` or `O` in that window opens the file in Orca's editor, at its top. The window shows the reviewed commit and the editor the file on disk, so Verdict compares the two first. When they differ it says so and opens the file only when you press again. When the file isn't on disk it says that. When the window could not read the file there is nothing to compare: it says so, and opens the file when you press again.
- The peek opens under the line: code on the left, places by file on the right. `↑` / `↓` choose, `Enter` or a double click goes there, `Esc` closes it and cancels the search. Drag its lower edge to resize it. In a narrow window only the list shows.
- Usages come in the order they are confirmed: this review's files first, then the nearest folders.
- A name on a deleted line is looked up in the base commit, under the file's old path. In a review of uncommitted changes, the review's own snapshot is searched.

Names are resolved by the TypeScript service, never matched by spelling: text search only picks which files to read. So two methods with the same name stay apart, and a name whose type is `any` is reported as undetermined. An answer is given only when every file of the repository that TypeScript asked for on the way was read: Verdict first reads the nearest 200 files the code imports, directly or not, then whatever is still missing, up to 600. When that isn't enough, there is no answer rather than a guess. The same goes for a package that is not installed: when its types could change the answer, there is none. Global names come from the declaration files that the file's own `tsconfig.json` includes, so two apps in one repository keep theirs apart. Nothing from the checkout is run: `tsconfig.json`, `jsconfig.json` and `package.json` are read as data. There is no network access beyond GitHub for a PR, and no model call.

The peek says **confirmed usages** and never claims to be complete:

- One search loads a limited number of files, runs for at most 20 seconds and shows 200 rows at a time. When a limit cut it, the peek says so and offers **Keep searching**.
- The search runs in a process of its own, with a heap capped at 768 MB. It lets go of what it loaded at 480 MB. Only a search that needs [more declaration files](#type-on-hover) gets a new process with a larger one, 1,792 MB, which takes up to about 2 GB of memory in all. Orca can run the worker in a program that Bun compiled, which starts no script, so there the process is the person's Node.js: the first one of version 22 or later on `PATH`, in `/opt/homebrew/bin` or in `/usr/local/bin` that starts and isn't in the reviewed checkout. Without one, Verdict says so. It ends after 5 minutes without a search. A search that gives no sign for 30 seconds is ended, as is one that is cancelled and does not stop within 3 seconds; the next search starts a new one. `node scripts/bun-worker.mjs` runs the search in a program that Bun compiled.
- A file over 1.5 million characters isn't read. When it holds the name, it counts as a place that couldn't be checked.
- When the PR's commit isn't in a local clone, only the PR's own files are searched for usages, and the peek says so. Every file is then a request to GitHub, so a search reads at most 80, project settings included; at least 20 of them are left for the types the PR's files use. When that isn't enough, the message says that only some files were read, and the peek that 80 is the limit without a clone.
- Clicking or pressing a key before the first result ends the search, so a late answer doesn't take you away from where you went.
- An import of a package from the same repository leads to its source when the root's `workspaces` or `pnpm-workspace.yaml` lists it.
- A library's declarations are read from the workspace's `node_modules` when they are there. Verdict names the package and does not open it.
- Only TypeScript and JavaScript are supported. SSH workspaces are not.

### Moved code

A block that was cut in one place and pasted in another, in the same file or another file of the review, shows as moved: its lines are blue instead of red and green, numbers included, and a solid blue bar runs at their left through the whole block. Lines changed on the way keep their red and green.

A title stands above the block at both ends:

- **What moved**, when the block is nothing but declarations: the name of the function, class, method or constant, two of them at most and then how many more. Other blocks have no name.
- **Moved to another file** or **Moved from another file**, and the place, such as `src/b.ts:40`. Within one file it says **another place in this file** and the line. Without room for these words, an arrow shows the way.
- **Its lines and what changed on the way**: **Lines 1–156**, always those of the file the title is in, then **1 removed · 2 added · 1 edited**, each only when there is one, or **No lines changed**. Both ends say the same about the way. In a narrow window it is `−1 +2 ~1` or **Unchanged**, without the range.

At one spot, an old line and a new one with text in them are one edited line, pair by pair. The lines left over were removed or added: one line that became three is 1 edited and 2 added. An empty line is always removed or added, never edited. An equal line between two changed ones, such as a brace, did not change.

Press what changed to go to the first such spot, and again for the next one. It is a stop of its own for `Tab`, only where something changed, and keeps the keyboard, so `Enter` goes on. Where lines were only added, the old place has none to show, so it goes to them at the new place.

**View new place**, **View old place** and the back and forward keys show the way: the page moves the last part, down or up, to the other end, and the whole block is lit there for 3 seconds. From far away it leaves out the code between. A key, a press or the wheel stops it. With reduced motion there is no movement, only the light.

At the new place, each line that was dropped on the way, and the old text of an edited one, shows as a removed line where it was. It has no line number, as it is no line of this file: copied code, comments and questions leave it out, and a selection may go across it. Only **Copy deleted line** in the menu beside it copies it. In Split it stands on the old side, beside the filler or the line that took its place. The old place keeps its red lines and shows nothing twice.

Press **View new place**, **View old place** or the place itself to go to the other end, or `Tab` to the place and press `Enter`; `⌃-` (`Alt+←` on Windows and Linux) comes back. In a narrow window only the place is there to press, cut in its middle.

The title takes one line of the diff, from the first draw on, so it moves no code later. It has no line number, a selection may go across it, and copied code leaves it out. In Split the filler on the other side is one line taller, so both sides stay level.

A false "moved" would hide a real change, so Verdict leaves out what it isn't sure of:

- A block needs at least 3 lines and 40 characters of its own. Imports, comments, and lines of only brackets don't count towards that.
- A block is found by lines that occur once among the removed lines and once among the added ones. Code copied to two places stays red and green.
- Lines must be the same, apart from one shift of the indentation for the whole block. Lines beside it that got another shift, such as those that went into a loop, stay red and green.
- Within one file only whole functions, methods, classes, types and top-level constants that run nothing are moves: one function, or plain values such as a table of texts and numbers. A constant with a call or with another name in it stays red and green, as it may get another value at its new place. Other lines are steps of something: out of a condition, into a loop or before a check they do something else, so they stay red and green.
- Between two files such lines must keep their order and indentation among all that went the same way. A step that now comes earlier or later in the function stays red and green. Whole functions may stand in another order.
- Another indentation is accepted only in languages where it means nothing: JavaScript, TypeScript, JSON, CSS, Go, Java, Kotlin, Swift, C, C++, C#, Objective-C and Rust. In all others (Python, YAML, shell scripts) a block must keep its indentation, and so must a block with text over several lines (a template), or one beside a quote that its hunk leaves open. A text that shows no quote in its hunk can't be told from code.
- Each line belongs to one move at most. At least two thirds of a block's lines of code must be the same, with no more than 5 changed lines in a row. So a function that only looks like the removed one stays red and green.

Line counts, **Viewed**, comments, findings and line numbers are those of the plain diff. Only the hunks are compared, so code copied from unchanged lines is not a move.

### Editor settings

**Editor settings…** (`에디터 설정…`) in View settings opens a window with how the code shows: [formatting changes](#formatting-changes) as is, folded or hidden, the look of a folded line and each kind of formatting; and Focus view, [Who last changed a line](#line-history) and Explains. Sample code beside them follows each choice. A choice applies and is saved at once, and `F` and `M` work in the window.

### Formatting changes

Changed lines that differ only in form fold into one row that still looks like a change: the diff's colours, a sign, red and green at the left edge, and the numbers of its lines. It says what changed in them, such as **Only line breaks, commas, semicolons changed**. **Formatting changes** in [Editor settings](#editor-settings) shows them **As is**, **Fold**s them (the default) or **Hide**s them. For a fold, **Folded line** chooses what stands before that:

- **Line counts** (the default): how many lines went and came, `−1 +4`.
- **First line of code**: the first of the new lines as it is in the file, and in Split the first of the old ones on the old side.

The row names indentation, spaces, line breaks, commas, semicolons, quotes and parentheses, up to three of them and then **other formatting**. Its tooltip, by hover or `Tab`, names them all and says why the lines are folded. When what changed can't be told for sure, such as another kind of line end, the row says **4 lines with only formatting changes**.

Press the row, or `Tab` to it and press `Enter`, to open it; it stays open until the review is closed or that setting is changed. A selection by drag or key that takes in a row opens it and goes on over its lines, so a comment, a question or an explanation gets the code. Find in the editor doesn't look into closed rows. A file with nothing else stays in the diff, and its header says **Only formatting changes**, with what changed as a tooltip.

A wrong fold would hide a real change, so each one is proven over the two whole files, and whatever is not proven stays open:

- **TypeScript and JavaScript:** both sides must give the same syntax tree, for the lines and for everything they stand in: conditions, every argument of a call, the tag of a JSX element, all cases of a `switch`. Only other statements, class members and JSX children beside them may differ. An earlier statement with a `return`, `throw`, `break` or `continue` in it (not in an inner function) may not: when one changed, came, went or moved, the lines below it stay open, and in a loop those above it too. A call that never returns, such as `process.exit()`, is not known as such an exit. White space, line breaks, trailing commas, semicolons, parentheses that change nothing and the kind of quotes may differ. `return` with its value on the next line is another tree, so it stays visible. So do lines broken or joined with a comment in them or right above, as `@ts-ignore` may be about the first line only.
- **JSON, CSS, Go, Java, Kotlin, Swift, C, C++, C#, Objective-C and Rust:** they fold only when both files are the same line by line but for spaces and tabs around the lines. One other change keeps the whole file open.
- **Every other language**, such as Python, YAML, Makefile, Markdown, Vue or HTML, never folds.
- White space inside a string, a template or a comment over several lines is text, so it stays visible. So does a file that cannot be read for sure, such as one with a syntax error.
- Lines with a finding, comment, thread, note, explanation or changed behavior never fold.

The hunks tell which lines may fold, so the row is there from the first draw. It says **Checking 12 changed lines for more than formatting…** until the search thread has read both files, which it does once a file is near the screen. What it can't prove, or has no answer for after 40 seconds, opens, and the code you are reading stays where it is. The three lines on each side of a real change stay open, as they explain it, and a part of a larger change folds only from 3 lines up. Added, deleted and renamed files don't fold, nor does a review with neither a repository nor a PR.

Line counts, **Viewed** and line numbers are those of the plain diff.

**By kind.** Each of the seven kinds has a checkbox in Editor settings. Lines fold or hide only when what changed in them can be told and every kind of it is on; with one kind off they are a normal change from the first draw. All are on by default. Lines that only moved sideways have the colours of a change when indentation or spaces is off, when nothing folds, and with formatting hidden wherever they are not. While formatting folds with both on, such a line outside a row has no colours. Kinds are told for a whole block: a line break and a trailing comma changed in one statement are one block.

**Hidden.** Instead of a row, the new lines stand as unchanged ones, as with GitHub's **Hide whitespace**: no colours, no old lines, and not in the line counts on screen.

- Only proven lines hide. Until then, and where it can't be proven, they are a normal change. So are lines with a finding, comment, thread, note, explanation or changed behavior, and moved code.
- The file's header says **13 formatting lines hidden**, old and new ones together. Its tooltip names what changed in them. Press it to show them in this file, and again to hide them. A file with nothing else says **Only formatting changes · 6 lines hidden**, and the lists of files say **Only formatting changes** in place of its counts.
- In Split the new lines stand on both sides, so both stay level. A line that is one line on both sides keeps its old number; the others have none there. A selection, `C` or `T` on the old side brings back the file's own lines first.
- A comment or question about a hidden line shows its block as a change from then on. Comments, what an agent gets, line history and **Viewed** work on the plain diff.

### Skipped lines

An `@@` row stands for the unchanged lines between two hunks, or before the first one. The buttons in its line-number column (on the old side in Split) open them, by click or by `Tab` and `Enter`:

- **20 lines or fewer:** one button opens them all.
- **More:** 20 lines on from the hunk above, 20 lines back from the hunk below, or all. Before the first hunk there is nothing above to go on from, so the first of the three is missing.

Opened lines are slightly shaded and have their real numbers on both sides. When all of them are open they stand under their row, which then reads **Fold 5 lines** and closes them again. They close when a new commit comes in or you go to another file tab; back in the review, the line you were reading is where it was, or the next line that shows.

- **Nothing is read before a press.** The number of lines comes from the `@@` rows. A press takes the file from what the colours of the code already read, else it reads one side of it, once per version. The text is not saved in the review.
- **Only the right version shows.** The file must have the same lines as every hunk. If it doesn't, or it can't be read, the row says why and what to do, and stays; a press tries again. The tooltip of its button has the original message.
- **They are not part of the change.** Line counts, **Viewed**, the hand-over and what changed since your last look are those of the plain diff.
- **Comments:** GitHub takes them only on lines of its own diff, so the comment button is missing on opened lines, and the `+` beside one says so and opens a question to your agent. A selection from the diff into opened lines counts as one of them. An explanation of opened lines is not saved, and a question about them leaves no dot. Folded under a question, the question moves to the file's header.
- The lines after the last hunk don't open: how many there are is not known before the file is read.

### Line history

Select code in the diff and press the history icon at the end of the selection, or press `T` with the caret on a line. A box opens under the line, as the usages do: one timeline, newest first. Each commit has its subject, author, age (the exact date as its tooltip) and hash, which a press copies, its pull request, which opens on GitHub, and its diff of these lines with the changed words marked, or none where less than half of a line stayed. The review comments its pull request has on them wait behind one button with their number. `↑` / `↓` go from commit to commit, `Home` / `End` to the first and the last, and `Esc` closes the box and cancels what is still being read.

Click a line, or move the caret to one, and faint text at its end says who last changed it: author, age, subject and pull request. Point at it, or `Tab` to it from the code, for a card with what that commit did to the line; press it, or `T`, for the whole history. `Esc` closes the card. **Who last changed a line** in Editor settings turns the text off.

- **When the text shows:** once the caret has rested for 250 ms and the answer is there, on one line at a time. Pointing at code shows nothing. A changed line says who last changed the code before this change; a new line, or one whose last change can't be read, says nothing. In the unified view a press on a deleted line shows it there too.
- **What goes first:** the agent cursor's label, a **Changed behavior** note, the title of moved code and the buttons of a selection. Where the line leaves less than 72 px, as in a narrow window, there is no text; with less room than it needs it is cut.
- **What the text costs:** in the clone one `git blame` of that line, or of the lines it replaced, and the diff of the newest commit it names. GitHub is asked once for each commit's pull request, also in a review without a pull request of its own when the clone comes from github.com; the text waits for that two seconds at most. Without the commit in a clone, GitHub is asked once for each file, not for each line, and for the diff once a card opens. Answers are kept while the tab is open, and what GitHub failed to answer isn't asked for again within a minute, except by the history itself.
- **Which lines:** a deleted or unchanged line has its own history at the merge base. A changed line has that of the lines it replaced: line for line when a change removes and adds equally many, else all the lines the change removed. The box's title names them.
- **New lines** have no history at their place before the change, and the box says so, also for code the change only moved there: its history is where it was removed. When several commits of the change wrote them, it lists those.
- **With a local clone,** `git log -L` follows the lines back through renames, ten commits at a time. **Show older commits** at the end of the timeline goes on. In a very large repository, where that takes seconds, the last commit of each line shows as `git blame` finds it. After 20 seconds the search stops with what it has, and the box says so. A merge commit is listed when someone wrote these lines in it, as for a conflict, and `git blame` still names it for one of them; its diff has the lines of both sides. Other merges are left out.
- **Without the commit in a local clone,** GitHub's blame gives the last commit of each line only, and the box says that older history needs a clone. The diff has three lines around these; text the commit wrote in more than one place shows at each. In a shallow clone the history ends where the clone does, and the box says that too.
- **Pull requests** are the merged ones that GitHub links to a commit. A review comment shows only when it is surely about these lines: a line it was written on is in the commit's diff with the same text and number, or, moved by other changes, with the lines above it. The box says how many others the file has; the pull request, one press away, shows them.
- In the unified view a deleted line can't be selected: press it and then the text at its end, select the line that replaced it, or use the split view.
- A diff shows at most three unchanged lines on each side of a change. In a window up to 520 px wide the box covers the line numbers too.
- Nothing of the history is read before you ask, except the last change of a line you click, and no model is called. A commit's review comments, and without a clone its diff, are read once it is in view.

#### The whole file of a commit

Double-click a commit in the box, press **Open the whole file's diff** (`전체 파일 diff 열기`) or press `Enter` on it: a window over the review shows the whole file before and after that commit, at your lines, which have a blue bar. A double-click on code still selects a word. The review's Unified / Split choice counts; in a window with less than 720 px for the code it is unified.

| Key | Action |
| --- | --- |
| `,` / `.` | The older / newer commit, as **Older commit** and **Newer commit** (`이전 커밋`, `다음 커밋`) do |
| Arrows, `Page Up` / `Page Down`, `Home` / `End` | Move through the code |
| `Esc`, `×` or a press beside the window | Close it. The keyboard is back in the box, on the commit shown last |

- **Which commits:** a switch in the window says which ones older and newer go through: **Changed this line** (`이 줄을 바꾼 커밋`, the default) or **Changed this file** (`이 파일을 바꾼 커밋`), also under the names the file had before. The commit on screen stays when you switch. Your choice counts for as long as the review is open. A commit that did not touch the line opens at its first change, and the window says **The line did not change here.** where the text on both sides shows that.
- **The commits of the file** start at the version the lines are of, and come from the clone, or from GitHub without one or with a shallow one. Of the merges, only those someone wrote in are among them. Git follows one name of the file at a time: where one branch renamed the file while another still changed it under the old name, that change can be missing here. If the commits cannot be read, the window stays with those of the line and says why; press **Changed this file** to try again.
- **Going on:** the commits on both sides are read ahead, and what was read is kept while the window is open. The code on screen stays until the next commit is ready. `2 / 7` is the place among these commits; `2 / 10+` means there may be more. At the last one that is known, the next ones are read: ten of the line, fifty of the file.
- **Which lines:** their numbers differ in each version and come from git's own diffs. Where they are not known for sure, as for some commits from GitHub, the file opens at its first change without a bar.
- **Names:** each side says its commit, and also its name where the commit renamed the file. **No file** stands on the side where the commit made or deleted it.
- **A merge** shows as its change only what someone wrote in it, against the lines of both sides, as the box does.
- **Without the commit in a clone,** both versions come from GitHub, for the first 300 files of a commit.
- **Not shown:** binary files, and files over 1 MB. The window says so.

### Type on hover

Rest the pointer on a name in TypeScript or JavaScript code and Monaco's hover, the one VSCode uses, shows its signature and its JSDoc after VSCode's 300 ms. It works in the diff, in the whole-file window and in the peek's code. The box stays while the pointer goes into it. `⌘K ⌘I` (`Ctrl+K Ctrl+I`) shows it for the name at the caret and reads it to a screen reader; press it again to move into the box, where the arrow keys scroll. `Esc` closes the box and nothing else.

The answer is a certain one or none, as for a definition. Verdict works the type out again with something else in place of every import, type and global that is missing. When the text changes, or a file could not be read, no type shows: so `const cwd = process.cwd()` without Node's types has no type, and is not called `any`. An `any` the code itself states is shown, one that only means TypeScript could not work something out is not. Where an import or a package of global types is missing, the two can't always be told apart, so no type with `any` in it shows. A name on a deleted line is looked up in the base commit.

In place of a type the box says why in one line, only where that is certain; otherwise nothing shows. Go to definition gives the same reason:

- **A package it needs isn't installed:** `package.json` asks for it, it is in no `node_modules` of the checkout or above it, and the answer changes with what stands in its place. When it is there in another version, or with Yarn's Plug'n'Play, nothing is said. After an install by npm, Yarn or pnpm the next look reads the packages again.
- **The code was read from GitHub, not from a local clone, so only some files were read:** what is missing is a package, or a file past the limits below.
- **The limit on files, memory or time was reached.**

A type is told under the project's own compiler options and global types:

- The options come from the `tsconfig.json` (or `jsconfig.json`) that includes the file. A config it extends is read from the commit, or from the workspace when git doesn't have it (an installed package's, or one a tool writes), and so are the declarations in its `typeRoots`. When one isn't there, as before a package is installed, only a type that is the same whatever it says shows: with the strict options on and off, without the DOM, and with Node's types counted as missing. An installed package is then looked up as a bundler does, unless the project's own `module` is CommonJS or Node's, so a package with other declarations for each way can show the wrong ones.
- An option that isn't written means what the project's TypeScript takes for it: 5 or 6, by the installed version or `package.json`. When the version isn't known, or no config includes the file, only a type that is the same with the strict options on and off shows.
- The DOM is there only when the project's `lib` has it. Without Node's types, `setTimeout` and the other timers have no hover, as those types change them; without another package of global types the config names, nothing of the DOM has. A custom element's tag or an event the DOM doesn't know has a hover only when the code that declares it was read.
- A package counts as missing when the installed version isn't one `package.json` asks for or one that `resolutions` or `overrides` asks for (where one of these says no version, as `catalog:`, a tag or a link, the installed one is taken). The lockfile isn't read. When a package isn't installed, its version is the range in `package.json`: a project that asks for `^5.4.5` and locks 5.4.5 is read as TypeScript 5.5 or later, so the result of a callback such as `filter((x) => x !== undefined)` can be told wrong there. Nothing shows in a project on a TypeScript older than 5.5, which tells other types for the same code, nor in one whose settings the bundled TypeScript 5.9.3 doesn't know, such as `target` or `lib` `es2025`.
- Code that declares globals or adds to a package (`declare global`, `declare module`) is read for the whole project. Without a local clone only declaration files are, 10 at most (with more, nothing shows), and the code the file imports. So a type can be told wrong there when a `.ts` file that nothing read imports changes a member the language already has, or adds to an interface whose keys a type lists (`keyof`). With a clone the same goes for files git ignores, such as types a framework generates.

What it costs:

- Nothing is asked when a review opens or while the pointer passes over code. The search starts once the pointer has rested for 150 ms, as VSCode's does, and moving to another name cancels it. An answer is kept as long as the diff is the same.
- Hovers have a TypeScript process of their own, with the same limits as the one for searches. `F12` and usages never wait for a hover, and what they loaded stays loaded. While both are in use, that is twice the memory, up to about 3 GB; each ends after 5 minutes without use.
- With a local clone it reads what it needs from git. On a large repository the first hover takes a second or two.
- Of installed packages it reads at most 1,500 declaration files and 12 MB. What earlier names read is let go first when it fills them. Only when the limit is still why a name isn't known, a new process with a larger heap looks again, with up to 4,500 files and 45 MB, or until its heap holds 1,000 MB, and answers then: the box comes later, not twice. The checkout keeps the larger limit until that process ends. Definitions are looked up the same way.
- The larger limit needs 3 GB of memory that no program holds, and only one of the two processes has it at a time: when the other needs it, an idle one ends, and one at work keeps it. If it ends a process by itself, the commits read there keep the smaller limit until Verdict's worker starts again.
- When the PR's commit isn't in a local clone, a hover asks GitHub for at most 20 files, and all hovers on one commit for at most 200. Finding the commit and checking the account take a few requests more each time. When 20 files aren't enough the box says so, and the next rest on the name goes on from what was read. After the 200, hovers on that commit ask GitHub nothing at all until Verdict restarts, and say the same.
- It makes no model call.

It keeps out of the way: there is no hover while the agent cursor speaks or marks code, or while a mouse button is held, and it opens on the side of the name where a selection's buttons are not. Nothing in the box is loaded from the network: a picture in a doc comment shows as text, and a link opens in the browser only when pressed. Only one box is open at a time. When `⌘K ⌘I` finds nothing certain, a screen reader hears so.

### 마지막으로 본 이후

When the review changed while you were away (or while it was open), a bar under the header says what: `새 수정 2 · 새 답변 1 · 지적 범위 밖 변경 3줄`, with `다음 새 항목 (4) N` and `모두 확인 완료`. `N` steps through only those: a finding with a new fix or a new agent answer opens as its card; a change outside every finding (more than 3 lines from any finding and not in any fix) shows its lines in the bar (`지적 범위 밖 변경 · src/config.ts:3 (+2 −1)`). Each mark clears once you look at it, and the bar goes away when nothing is new.

- An accepted finding with a fix you have not judged shows the fix's lines (before and after) tagged `새 수정`, and the footer offers `수정 확인 A` and `다시 수정 요청 R`. 다시 수정 요청 takes the decision out of the submitted set (`fix.verdict: 'reopened'`), so the next 리뷰 완료 hands it back; `review_get_decisions` shows `fixVerdict`.
- What you last saw is kept per person in `orca.storage` under `seen:<review id>` (`src/decisions.ts`): each finding's fix time, agent answer count and answered requests, and the working tree as a commit. The worker makes that commit with `git stash create` (it writes an object only; no ref, stash entry or working-tree change; a clean tree gives HEAD) and later diffs the working tree against it (`git diff -U0 <sha>`). Untracked files are not in it. The answer stays under Orca's 1 MiB limit: past a 700 000-byte budget a hunk comes without its lines and shows as `지적 범위 밖 변경 · package-lock.json:1200 · 너무 커서 여기서 보여 줄 수 없어요` (counted by its header's sizes).
- The editor sees outside writes without polling: the document session's `onReplace` delivers the file each time the agent's MCP tools write it (Orca watches the file), and the working tree is read again on window focus.
- The worker waits on agents through `agent.status.changed` (`agentWaiter` in `src/handoff.ts`): a re-review or a converted self-review opens as soon as the agent's turn ends, a fix waiting on a blocked session goes once it is answered, and a resumed session gets its prompt once it is ready. Each wait keeps a slow timer (15 s for a new review file, 30 s for a blocked session, 5 s for a resume, the skill driver's 2 s tick) because an event can be missed: a worker restart drops the subscription, a pane Orca cannot tie to a workspace has no workspace id, and a file an agent writes mid-turn comes with no status change. A session the person chose (`sessionReady`) is waited for up to 60 s while it starts, and refused at once when its terminal is gone.
- Orca types only into the focused workspace, and Verdict brings one forward only right after a press. A question asked about lines, a whole file or a finding for an agent in another workspace shows that workspace only until its text is typed, then the review again (`bring` in `src/agent-session.ts`); if Orca does not show it, nothing is sent and the question goes back into its box with the reason. A skill run's later texts, also after a restart, wait until the person opens that workspace; the run's chips say so.
- While you are not on a review (its workspace is not the focused one, or another tab is in front), the worker shows a desktop notification (`notifications.show`, capability `notifications:show`) when an agent answers in it, attaches a fix to it, or finishes the re-review you asked for: one per change, read again on each agent status change in that workspace and counted by id, so the same answer is never told twice. It watches the reviews an editor reported since the worker started (the 20 most recent).

### 검사 in the header

The header shows the project's checks when there are any: `검사 통과`, `검사 n개 실패`, `검사 중` or `검사 생략` (every check skipped); click for the list (name, status, link opened in the browser). Two sources:

- What the fix agent ran: `review_attach_fix` takes `checks: [{ name, status: pass|fail|pending|skipped, url? }]` (stored as `checks`, replaced on each report). `FIX_PROMPT` and the tool description ask for it. After a refresh to a commit they did not run on they stay, with `earlier: true`, and show as `이전 커밋의 검사`.
- For a review with `repo.head`, GitHub's checks on the PR of that branch: the worker runs `gh pr checks <number> --repo <owner>/<repo> --json name,bucket,link` in the workspace (`gh` on PATH, else `/opt/homebrew/bin` or `/usr/local/bin`). No new capability: the worker already runs git. Without gh the list says so; without a PR nothing shows. It is read when the review opens and when the agent reports, then every 30 s while a check still runs, and stops once all have ended.

### Places after 새로고침

Where lines go on **새로고침** has one answer, `place()` in `src/gh-model.ts`: the PR's two diffs first, then the file's own diff between the old and the new commit (`gh.lines`: the clone's git, else GitHub's file contents). A suggested edit, note or explain place neither can tell keeps its old line and gets `unconfirmed: true`, shown as `새로고침 후 위치를 확인하지 못함`; nothing is dropped. A finding still to decide follows only lines whose neighbours did not change, else it stays with its old round. Comment boxes and question cards need a line the new diff shows, so they follow their text only (`carryAnchor`, the same `follow()` as findings) and otherwise become a file comment. Of a review whose files are the agent's own (`repo.readAt`) only the shown lines count; the rest is placed by the file's diff since that commit.

A review file takes 8 MiB at most. Lines a finding (its edits and steps too), a note or an open box is on may use all of it; the lines of other files are kept only while the whole file stays within 7 MiB, so later findings and answers have room. The biggest of those files go without their lines first. One rule (`fitted()` in `src/gh-model.ts`) wherever Verdict adds lines: a new PR review, a review an agent writes from `repo.base` and `repo.head` (its answer names the files without lines), 새로고침 (which tells the worker what is on which file before it measures), lines read in for a review written without them, and a merge with an outside write. A local diff over 16 MiB is cut before that: its files are read from the smallest to the largest, and each that no longer fits goes without its lines (`fileByFile()` in `src/git.ts`); a finding cannot be on one. When lines something is on would not fit, the review stays as it was and says so; after a refused merge, saving the tab writes over the outside change.

## GitHub pull requests

Open **Verdict** in the right sidebar to see open PRs grouped by local GitHub project. Filters decide which ones. The ones you keep at hand are buttons under the search box: one press turns a filter on or off, a filter that is on is filled and has a check, and its tooltip says what it does. A long name is cut on the button; the tooltip then starts with the full name. The **filter button** at the end of the row opens the list of all filters under it.

- **표시할 PR** (PRs to show) holds **리뷰 요청** (Review requested: your review or one of your teams' was requested), **내 PR** (Mine) and **승인 안 된 PR** (Not approved yet: other people's PRs that are neither drafts nor approved). Several that are on are joined. With none on, every open PR shows and projects start folded. The number beside a filter is how many PRs it has by itself, with the filters under **More conditions** applied.
- **추가 조건** (More conditions) holds **작업 중 제외** (Hide work in progress), which leaves out PRs labelled `WIP` or `DMG` from every list, your own PRs too. Only labels decide, not GitHub's draft state.
- The **star** (**목록 위에 고정**, Pin above the list) puts a filter among the buttons, and pressed again takes it away. A filter works the same either way, so one that is on but not at hand shows only in the list.
- The **pencil** opens a filter in place of the list. Change its name (40 letters at most) and its description (100), which is the button's tooltip. An emptied description goes back to the built-in one. **조건** (Conditions) shows what the filter asks GitHub for and does not follow your words. **필터 삭제** (Delete filter) removes it, built-in ones too; **되돌리기** (Undo) under the list puts back the one deleted last until the sidebar is loaded again. Names and descriptions you have not changed follow Orca's language.
- The **box** under the groups takes a request in your own words, in any language, several wishes at once if you like: add, change, delete, reorder, turn on or off, put above the list, or bring back a built-in filter. A new filter is on and at hand. Below the box Verdict says what changed and how many PRs are left. **Undo** takes back the whole request in one step: filters it added go, those it deleted return, and in the others only what the request changed goes back, unless you have changed that yourself since. A request that needs no change says so and keeps the Undo before it. When no PR is left and a changed filter names a label or branch, Verdict asks you to check its spelling.

The box is the one part that needs an agent: `agentRunner` chooses it (with `auto`, Claude, or Codex when no Claude CLI is found and `directorCliPath` is empty; an agent or a path you set yourself is never replaced), and `explainModel` and `explainEffort` apply. The agent gets your request and your filters (names, descriptions, conditions) and no PR titles, labels or comments, and answers with data. Claude runs without any tools. Codex keeps its shell in a read-only sandbox, so it could read files on this computer but change none; its web search, MCP servers, plugins and hooks are off, as for explain. Verdict checks every part of it (`src/pr-ask.ts`) and writes the GitHub search itself, so an answer with one unknown condition or value changes nothing. Logins are looked up on GitHub first, since a filter that leaves out an unknown author would find nothing. Conditions can be about: author, assignee, reviewer, requested reviewer, commenter, mentions, draft, review state, checks, labels, whole words in the title, base branch, number of comments, and hours or days since a PR was opened or updated (kept as an age and worked out at every read). Anything else, such as size, files, repository or sorting, is refused with a reason. A refusal, no answer within a minute, or an unusable answer changes nothing, and your text stays in the box. There can be 20 filters. The call's cost is not in a review's cost ledger.

Review requested and Hide work in progress are on at the start. GitHub does the filtering, so counts and paging match the list. Changing a filter shows at once; the list on screen stays until the new one arrives, project by project. Verdict remembers the filters across restarts, applies them in every Orca window and keeps the lists of the six sets of filters used last. What 0.10.0 saved, its tab, its two checkboxes and your own `inProgressLabels`, becomes the matching filters once, at the first start after the update, also when versions in between were skipped. With any filter on, GitHub returns at most the 1,000 most recently updated PRs per project, and the list says so when a project has more. The first read names every project in its final place with a loading row, reads up to four batches of four projects at the same time, and shows each batch when it arrives. The workspace's project is read first in a batch of its own, then recent ones. A project that arrives late takes its place and can move the rows below it. You can open the PRs that are in while others load. Projects without PRs leave the list together at that point. A batch that fails or takes over eight seconds is asked again one project at a time, so one project does not hold back the others. The sidebar keeps loaded lists in memory, reuses lists fetched in the last five minutes, and leaves older results visible during a refresh, which replaces each project when its answer arrives. If a refresh keeps previous rows for an unreadable project, the next automatic check tries again. A project with no previous rows shows its error without invalidating the list. The last list of each of those six sets of filters, with the titles and authors of private PRs, is also stored unencrypted in Orca's plugin storage on this computer, so it shows with its age after a restart and is then refreshed. Each stored list takes at most 250,000 bytes; the oldest PRs of each project are left out first. The stored lists are deleted at the sidebar's next account check after the GitHub account changes or you sign out, not at `gh auth logout` itself. They are shown before GitHub answers only when `gh config get user` names the same account; with a token in `GH_TOKEN` or `GITHUB_TOKEN` the sidebar waits for GitHub instead. The sidebar checks your GitHub CLI account when the panel is shown, gains focus, refreshes, or changes filters, even when it reuses a fresh list. The panel draws at once with the filters and search text you last used, also after a restart, and replaces its loading rows with the saved list when the worker answers. If the saved filters are not known yet, only their space is drawn until storage answers. If storage fails or takes longer than two seconds, the filters start as they were at first. Large lists keep as many pages as fit within the 500,000-byte and 9,900-value reply budget. Load more stops at that limit, and a growing list can retain fewer extra pages after a refresh. If you switch accounts with `gh`, the previous account's list can remain visible until this background check finishes. Coming back to the window during a read checks only the account, and starts over if it is another one. Opening a PR checks the account again, on this computer only, before a kept review opens; GitHub is asked behind it. In every list the project of the workspace you are looking at comes first, then the projects of PRs you opened lately in Verdict, newest first, then the rest by name. The workspace's project is matched by its GitHub `owner/repo` (a worktree uses its parent project), so two repositories with the same name are told apart; a workspace on another host matches nothing. Switching workspace reorders the loaded list at once without waiting for GitHub. An opened PR counts the next time the sidebar is shown or the workspace changes, so a press or a refresh never moves the list. If the order is not known within two seconds, the list is drawn without it and sorted at the next of those moments. The scroll offset stays where it is. Verdict keeps the 20 most recent projects across restarts and drops them when `gh` uses another account. With more than 50 projects, the focused one is read with the first page; a recent one on a later page moves up only within that page. **Refresh** shows a spinner in its place while a refresh you started runs; checks Verdict starts by itself show none. Each project's heading shows its PR count in a badge and, folded or not, an **X** at the right edge that hides the repository. Hiding takes the repository out of every list, count and search at once and stops reading it from GitHub, also in a read already running and when it is the current workspace's. **숨긴 저장소** (Hidden repositories) below the list, folded each time the sidebar opens, holds the hidden ones, newest first; **표시** (Show) brings one back to its place, where a loading row waits for its answer. If the list is under five minutes old, only that repository is read. The choice is kept by `owner/repo` for up to 100 repositories (hiding one more shows the oldest again), across restarts and GitHub accounts, and every Orca window follows it. If it cannot be read from storage, every repository shows. It is separate from Orca's own hidden projects, and a PR of a hidden repository still opens by URL. Search matches loaded titles, PR numbers, authors and projects. Expand a project and use **Load more** for earlier PRs. Large lists also offer **Load more** to page through projects.

Choose a PR to open its Verdict review without checking out the branch. Verdict reuses the PR's last workspace if it still belongs to the project. Otherwise it uses the focused workspace if it belongs to the project, or the project's main workspace.

The first time, the review opens once it is read from GitHub. After that, the review file opened last in that workspace opens at once and GitHub is read behind it. This needs `gh`'s local account to be the one the file was read as; with another account, a token in the environment or a file that cannot be read, GitHub is read first. A tab already showing the PR reads GitHub again too. If the PR has new commits, the review keeps its diff and offers **Refresh**. If GitHub cannot be read, the tab says so with **Retry**. A desktop notification appears only when the review file could not be updated.

In Orca’s tab bar, choose **+ → Open GitHub pull request…** to open the PR picker.

Review comments display Markdown tables, nested lists, read-only checkboxes, strikethrough, and simple collapsible details. Oversized content is shown as source text.
Pictures attached to a comment on GitHub (PNG, JPEG, GIF and WebP, up to 5 MiB) show in place once they come near the screen; pressing one opens it in the browser. Videos, SVG files and pictures from other sites stay links, and so does a picture that cannot be read or, with reduced motion on, one that is animated. Pressing Refresh tries one that could not be read again, unless it can never show. Verdict asks `gh` for the comment's own picture address and reads the picture from GitHub without a token.
Mermaid flowcharts and sequence diagrams in a comment are drawn once they come near the screen, each source once per theme; **소스 보기** (Show source) shows the code. In the **대화** tab they are as wide as the list, and **넓게 보기** opens the comment with the picture at full width. A diagram is drawn only when each line is a plain statement of these two kinds (nodes, links, subgraphs; participants, messages, notes, blocks) of at most 400 characters, with at most 4,096 characters and 200 statements and links in all; otherwise it stays code. Its colours and links are dropped, and file names in it are plain text, as in the rest of the comment.
The PR picker accepts a URL, an `owner/repo#123` reference or a PR number for the current repository. Comments stay pending until you submit the review unless you choose to post them immediately.

- Comment on lines or files, reply to and resolve threads, and mark files as viewed. On a finding, `C` includes a short description of the problem and offers a suggested fix when available. Insert the suggestion with `Tab` and edit it before posting.
- A reply, a new comment and a resolved or reopened thread show as soon as GitHub has saved them. Verdict then reads the whole PR again behind them and corrects what differs. **Submit review** and **Discard pending review** in the submit dialog wait for that read.
- The submit dialog counts the comments, replies and changed edits you wrote for this PR but did not send, since they are not part of the review. You can submit all the same. **View comment** closes the dialog, keeps your summary and verdict, and goes to the first one's box, or to its text in the list above the diff when its place is gone.
- Ask an agent about a thread, and its answer can also suggest a reply, written from your side as the PR's author or as a reviewer. The suggestion appears in grey in the empty reply box: `Tab` puts it in as text, `Esc` hides it, and nothing is posted until you press reply. Each new answer replaces it; one that comes after you posted a reply suggests none. Text already in the box stays.
- A thread shows one box at a time. **Ask a follow-up** at the end of the last answer opens the question box there and folds the reply box to one line. That line, **Cancel** or `Esc` in the empty box goes back, and so does sending. Text in either box is kept. The thread's own **Ask** is there while no answer offers a follow-up.
- Checking **Viewed** (the box in the file header or the **Files** tab, or `V`) folds the file at once, and unchecking opens it. A file already Viewed opens folded, one GitHub marks as changed since opens unfolded in a PR of up to 60 files, and a write GitHub refuses puts the file back. Click the file name to open a Viewed file or fold another one. That choice stays over a reload, a restart and a refresh until the file's diff or its Viewed state changes. Going to a finding, thread or line in a folded file opens it and leaves Viewed as it is, and a key that would decide a finding in a folded file opens it first. A file marked Viewed on GitHub while you write in it stays open, and what you open, fold or go to before GitHub answers stays that way. A local review without a PR remembers folds too.
- The **대화** (Conversation) tab beside **지적** and **파일** lists the PR's general comments, review summaries and threads, oldest first, with resolved threads folded at the end. Its number counts the comments, summaries and threads, resolved ones too, but not replies or comments hidden on GitHub. Long comments are cut, a bot's sooner; **더 보기** shows the rest, also of a thread on the diff, whose replies are read there. **넓게 보기** at the right of an entry opens it over the diff at full width: a comment, or a thread with its questions, answers, buttons and boxes. The thread is only there then, unsent text included; the list keeps its first comment and says it is open on the right. Code in a comment, and the code a thread without a line was written on, is one row in the list (**코드 N줄**); the full-width view shows it, with long lines unwrapped. A code block there, on the diff and in an agent's answer has the editor's colours for its language, whose name it shows, and a copy button. `Esc` (in a text box, once more) goes back to the code where it was. Going to a finding, a file or a line closes it, and so does the first press of a key that acts on the finding behind it, which then does nothing else. Replies are written in the list. Verdict does not write general comments.
- Press a thread's `path:line` to see it in the code. This opens the file and exits any walkthrough, while the list stays where you were reading. Selecting a thread in the code marks its entry in the open tab. To reply to or reopen a resolved thread, open the PR in a worktree.
- A thread without a line in this diff is read, answered and resolved in the tab, with the last lines of the code it was written on. Its `path:line` goes to the file as it is now, at the original line only when that line and the three above it are still there, in one place. Otherwise the entry says that only the file opens. When the file is not in the diff there is nothing to press.
- In comments and answers, a GitHub link to a line goes to that line in Verdict when this diff shows it at the same commit. Other links open in the browser.
- A file link with a shortened path in an answer (`domain/model.md:12`) opens the file that ends with it at the reviewed commit, from the checkout or from GitHub. When several do, the likeliest opens at once: a file this PR changes, then the one that shares the most folders with the thread's file, or without a thread with the changed files. One without the cited line gives way to the next, up to five files. A line above the code says how many match, and its list switches to another; the same link opens the file you chose again while the review stays open. A relative link goes by its address in the same way, whatever its text says. When no file matches, or GitHub sends only part of its file list and none in it does, the reader says so and offers the repository's files on GitHub at that commit.
- If GitHub does not answer for the comments or the summaries, or takes over three seconds longer than for the threads, the tab says which and offers **다시 시도**. The threads and the diff do not wait. A slow read goes on, and trying again picks it up unless the PR has changed since.
- Select lines to ask an agent about them; the answer shows under the lines, with clickable citations, a walkthrough for multiple locations, and inline Mermaid flowcharts and sequence diagrams.
- When the PR gets new commits, **Refresh** moves the review to the new head, keeps your decisions and text, and marks any suggested edit or note whose place it could not confirm.

Ask for an edit from a PR question card. When the agent answers with a proposal, the card shows the changes, the workspace, and the repository and branch a push goes to. Approving starts a new agent in the PR's workspace, in the background. Verdict creates a worktree if there is none, and your review and focus stay where they are.

- While another agent works in that workspace, the card names it, and you can approve once it finishes.
- If the workspace has commits the PR does not, the card lists them before you approve, since a push includes them. If it is behind the PR, update it first: Verdict does not pull or reset it. The agent is told to leave uncommitted changes that were already there out of its commit.
- If you may not push to the PR's branch, or Verdict cannot confirm that you may, the work stays local.
- If the PR, the workspace or the proposal changes before you approve, nothing is sent and the card shows the current state.
- If Verdict cannot save the approval or the cancel, it sends nothing and the card says so.

**View in session** then opens the terminal of the agent at work. Its result appears in the same card. A follow-up question goes to the agent that answers your other questions, along with that result, and another edit needs another approval. Refresh the review to see commits pushed after approval. A proposal can be approved for 30 days.

### Merging an approved PR

The PR header offers the merge on an open PR when GitHub's review decision is approved. While a required review is missing, someone whose own approval is on the latest commit also sees the button, off, with the reason. Where no review is required, one standing approval by anyone with write access is enough, also for the PR's author, and a standing request for changes holds the merge; without an approval the header says so. **#N ↗**, the PR's number in the header, opens the PR on GitHub in every state. As on GitHub, an approval stays when commits follow it, and the confirmation says so when every approval is older than the latest commit. The merge is not offered on a draft or without write access, and it waits while a comment or other write you sent is being read back.

- **Methods:** `readMerge()` in `src/github.ts` reads them in one GraphQL query: those the repository allows and every rule of the base branch allows (rulesets, linear history, classic protection as far as your account can read it). The button starts with your GitHub default. **▾** picks another for this PR and is not stored. When the rules cannot be read whole, no method is offered and the header says why. Where a merge queue is required, the button opens the PR on GitHub.
- **Not now:** conflicts, requested changes, missing approvals, required checks that failed or are still running, conversations that must be resolved, a branch that must be up to date or any other rule disable the button, with the reason next to it. While GitHub is still working it out, Verdict asks again after 2 s, then less and less often, up to every 30 s. This holds for administrators too: GitHub's `mergeStateStatus` counts an unmet rule of classic protection for them as well, but its API would let them merge past it.
- **Ruleset bypass:** GitHub's API merges past a ruleset without a word for someone who may bypass it. If you may (`current_user_can_bypass` on a ruleset of the branch), Verdict offers no merge and the header says why; go on from **#N ↗**.
- **Merging:** the confirmation names the branches, checks, approvals, failed optional checks and comments you have not submitted. `⌘↵` (`Ctrl+Enter` on Windows and Linux) merges and `Esc` cancels, until the merge is sent. What it says is what is sent: if the head, base or allowed methods change while it is open, it turns off and says so. Verdict reads the account, head, base branch and rules again right before it merges, and merges nothing if they changed. Its last read before the merge is `mergeStateStatus`, the base branch and the reviews. What changes after that read is not caught by Verdict. GitHub refuses a new commit for everyone, and a required rule that stops being met for everyone but an administrator. It refuses nobody when the PR's base branch changes, or when a review that is not required is withdrawn. If GitHub's answer is lost, the header says that the outcome is unknown and Verdict keeps reading the PR, less and less often. No tab can send a second merge for that commit until GitHub shows how the first one ended, or still shows the PR open on that commit after three minutes. The header then says that it was not merged as far as Verdict can see, and a new confirmation can send it again. Only in the seconds after a restart of Verdict's worker, until the tab that lost the answer has told the new one, another tab could send one; GitHub merges a PR once and refuses it.

GitHub's defaults make the commit message. Verdict deletes no branch or worktree; GitHub's own setting to delete head branches applies.

### The PR of a branch

Every lookup by branch is `prOfHead()` in `src/github.ts`: the review's GitHub panel, the checks, the status bar, opening a new workspace's review and finding a PR's workspace. It asks where git says the branch lives: what it follows (`branch.<name>.remote` and `.merge`), and where `git push` sends it (the remote git names, its push URLs, and each destination its push refspecs give). A branch renamed locally is found by the name it follows. When more than one open PR fits, the branch may only have been started on the PR's branch, or one of the places could not be read, nothing is guessed: the PRs are named with their title and state and the person picks. That is in the review's banner, and in the open-PR form when the status bar or a new workspace's automatic open asked. The pick holds until the worker restarts. Verdict checks it again before GitHub writes and asks again if it no longer fits. A branch choice made in another tab stops an older write before it posts, and an older refresh before it changes the review. **PR 변경** beside the PR's number stays available after refresh. Once the checkout review shows a PR diff, choosing a different PR opens a separate review and preserves the current review. `gh` lists the 30 newest PRs of a branch name; past that the open ones are read too, up to 100, and more than that is said.

Unsent text, open boxes, question cards and the chosen verdict belong to one review round, its PR and its `gh` account (without a PR, to the checkout's branch). They come back with that review, with its submit box open again, for as long as the editor tab lives. Meanwhile their texts are listed above the diff with their PR and account, to read, copy or discard, even when the input box is closed or the PR cannot be loaded. A text whose box is drawn is not listed, also when that box is scrolled out of view. Undo and redo while a comment or review is sending still keep track of which text went to GitHub.

## 에이전트에게 고치게 하기

**리뷰 완료** shows the decision counts. Enter jumps to the first undecided finding. With none left it hands the review over, also with files unchecked. Expand **파일 N개 보기** to see files by folder with counts for available diffs. Click a row or move with ↑/↓ and press Enter to open the file. **다음 미확인 파일** continues through the remaining files from the bottom bar. You can also choose **에이전트에게 전달** while findings are undecided. Esc closes the dialog.

**에이전트에게 전달** saves the submitted review before handing the fix to an agent in its workspace, once per submission (and once more on **수정 n건 다시 요청**, below). A save failure appears in the dialog and stops delivery. If Verdict hands off the review but cannot keep the decisions in the branch ledger, the dialog stays open and warns that dismissed findings can come back.

1. **기존 세션에 보냈습니다**: the session that wrote the review (`createdBy.sessionId`) is open in an Orca terminal. It gets the prompt with `terminal.sendText` at once, also while it works: the summary then says `작업 중인 에이전트에게 전달했어요. 진행 중인 작업을 마치면 읽어요.` (`handoff.queued`). Measured on scratch agents: Claude Code shows the typed prompt as `Queued` and runs it as its next turn when the current one ends; Codex takes it into the running turn and answers it there. Only a `blocked` agent (a permission or question prompt on screen, where typing would answer it) is waited for (15 min at most), and the summary says so.
2. **이전 세션을 다시 열었습니다**: that session is closed, so it is resumed with `agent.resume`, then given the prompt. A review without `createdBy` resumes the workspace's newest session that no terminal runs; the summary names it. Not a PR's review (below).
3. **에이전트를 시작했습니다**: otherwise a new agent (`fixAgent` setting, else Orca’s default) with `agent.launch`.

A PR's review (`github`) may be open in another folder than the one its branch is checked out in. One rule says where every prompt about it goes: the agent chip, a question, a review skill, a hand-off and the next round, from the review or the status item (`agentFor` in `src/agent-session.ts`).

- **Folder:** a checkout known to be the PR's (its head branch, `pr-<n>`, or its head commit), else the review's own. Never just any checkout of the repository. The head branch is remembered from the last time GitHub answered, so signed out it still counts.
- **Agent:** a session this review names (`createdBy`, the last hand-off, a skill run, or the agent started for this PR before), live in any workspace, the author first, or closed. A hand-off resumes the closed author before it uses the agent started for this PR, which was told not to change code. An agent Verdict just opened for this PR, from the chip or for a question, is waited for until it first reports, for a minute at most (`STARTING_MS`): Orca lists its terminal before its agent. Else, only in a checkout known to be the PR's, a live agent whose session is not known to be of another branch. Else a new agent. In a folder that is not on the PR's branch it is told so, with the PR's branch and commit, and works in a git worktree of its own.

When the agent is in another folder, the prompt names the review's `workspace` and the `checkout` that `review_attach_fix` reads the fix from (refused when it is not of the review's repository), and for a next round the `previousWorkspace` of the earlier one.

A plugin cannot save a custom editor tab, so on 에이전트에게 고치게 하기 the worker writes the submitted review to the file itself (merged by id with what an agent wrote meanwhile), the tab goes back to the file so there is no unsaved dot, and nothing waits for ⌘S. ⌘S only saves; pressing it before or after the hand-off changes nothing about it. The editor's frame is not told its file's path, so the worker finds the file by title and finding ids anywhere in the review's workspace (then the focused one, then the others): `.orca/reviews/` is only where new reviews go, and a review opened from `examples/` hands off the same way. The MCP tools take that `path` for any `.orcareview` inside the workspace (no links out of it); `id` still means `.orca/reviews/<id>.orcareview`. A failed hand-off says what went wrong and how to tell an agent yourself; it never asks for ⌘S, which the hand-off does not need. The prompt is `FIX_PROMPT` in `src/handoff.ts`: read `review_get_decisions`, fix only accepted findings, answer questions with `review_answer`, apply instructions, `review_attach_fix`, run the project's checks, no commit, push or GitHub posting. The handoff (path, agent, session, terminal, time) is written to the review as `handoff`, so a second press or a reopen shows it with a **터미널 보기** button (`terminal.focus`) instead of starting another agent. On failure the summary shows the reason and the manual path.

When the agent stops part way, the person asks again: two minutes after a hand-off with accepted findings still unanswered and no new decision, the send button reads **수정 n건 다시 요청** and the same decisions go out once more. `handOff` refuses it while that agent works or waits on the person (`canAskAgain` in `src/decisions.ts`).

Capabilities it needs: `agent:read` (`agents.list`: find the author's terminal and whether it is idle), `terminal:send` (`terminal.sendText`: the prompt), `history:read` (`agent.listSessions`: the session to resume), `agent:launch` (`agent.resume`, `agent.launch`).

### Review order

The bar below the header groups changed files into contracts, core logic, callers, tests and files you can skim. Generated files, lockfiles, mocks (`mocks/`, `__mocks__/`, `user.mock.ts`, and in Go `mock_store.go` or `store_mock.go`, but no tests), Storybook stories (`Quote.stories.tsx`), images and other binary files, pure renames and import-only edits are for skimming and still count toward the file total. (A file GitHub gives no content for is known as binary only by its ending.) The diff, file keys and **Next unchecked file** follow the same order, except that **Next unchecked file** goes to the unseen files of **Look first** ([below](#reviewmd)) before any other. Select a step to open its first unseen file. A review with one step only uses the group in the **Files** tab.

**Expand map** keeps the steps at the top and shows the file in view and its direct connections. Hover or focus another box to see its connections. When the window is narrow, those connections appear as text. Select a box to jump to its file. A bundle also expands in the **Files** tab and opens its first unseen file, or its first file when all are seen. Steps with more than six files group them by folder or feature name. Extra bundles share the last box, so files inside it can still show connections. Open maps, map scroll positions, and expanded groups return when you switch back to the review tab. In a review with findings, the Findings tab keeps its existing layout.

Verdict computes the initial order from the diff, including for a PR without a checkout. A folder decides a step only when its whole name is the word: `src/api/` holds contracts, `apps/core-api/` does not. The configured director CLI can refine the order, names and reasons in one call per review head. Verdict keeps positions through the latest seen or current file when the refinement arrives and restores the applied order on reopening. If the CLI fails, the rule-based order stays visible and the next open can retry. New commits refresh the order while keeping the review’s seen history. When the cursor is enabled, its first-use guide offers to open the map. Cursor Off keeps the bar and map available and does not request automatic refinement.

#### REVIEW.md

Write what matters in a `REVIEW.md` at the top of the repository, in any language. No headings or syntax are needed, and paths and globs work too:

```markdown
Business rules live in the domain folders, so read those first.
Routes under `apps/*/src/routes/**` get validation and tests automatically: skim them, unless permissions change.
```

Files the project wants read first go into a **Look first** step at the front. The line over them gives the project's reason, starting with `REVIEW.md:`. Files the text says nothing about keep the usual order.

- **Which file is read:** the one at the tip of the base branch, so a pull request cannot lower its own files. For a pull request `gh` reads it from GitHub in one request, also with a checkout, which may be behind. If that fails, `REVIEW.md` counts as not read, with a line in the plugin log, and an older file in the checkout is not used. For a local review it is read from the checkout with git, without a fetch. A file over 32 KiB counts as missing, with a line in the plugin log.
- **Who reads it:** the file's text goes to the agent chosen for the cursor. It turns the text into path rules once per content, and the cost is booked on the review that was open. Later reviews are sorted by the stored rules without a model call. The rules of the 30 most recent versions are kept.
- **Guidance that depends on the change**, such as "unless permissions change", is judged by the refinement of each review, which gets the text too when it has rules. It can only take a file out of **Safe to skim**.
- A file with a finding or a **Changed behavior** entry is never put in **Safe to skim**, neither by `REVIEW.md` nor by the usual order. When its first one comes while the file is seen, chosen or being read there, it stays until the review is next opened.
- Rules that arrive late, as in the first review after `REVIEW.md` changes, still put the unseen files to read first into **Look first**. What you are reading stays under your eye: seen files, the chosen file and the files from the top of the screen to the first one that starts on it stay in their step, and the diff keeps its place on the chosen file while all of it shows, otherwise on the file at the top. Other files before them keep their order. **Look first** is open in the **Files** tab until its files are seen, unless you fold it. With no file chosen, the next-file key opens it first.
- When the agent fails, takes over 20 seconds or is missing, or the cursor is off, the stored rules hold, else the usual order. A call that failed is not made again for the same text and agent settings for ten minutes, unless you were signed out.

Claude Code's own code review also reads `REVIEW.md`, so one file can guide both.

**Draft REVIEW.md** is the last row of the **Review skills** menu while the base branch is known to have no `REVIEW.md`. It fetches the default branch of the repository's remote, makes a new worktree from it in the background and starts the agent chosen beside **Open agent** there, with the [init-review-md skill](../skills/init-review-md/SKILL.md). The review stays in view and its own worktree is not touched.

- The row needs an Orca project of the repository on this computer. A PR opened without a checkout has the row when such a project exists. An SSH project, a plain folder, a repository Orca does not know, a `REVIEW.md` that could not be read, or a change that itself touches `REVIEW.md` has none.
- **Suggested sentences for REVIEW.md** takes the row's place once the base branch has a `REVIEW.md` with text of at most 32 KB. The same worktree and agent follow, with these differences:
  - **What is read:** your review comments on the 100 pull requests of other people that you reviewed last on GitHub, through your `gh`, and your decisions, dismissal reasons and comments in the reviews of this repository's worktrees here. Review files that git tracks are left out, as someone else may have committed them, and so are reviews of pull requests outside the repository. A deleted worktree's reviews are gone, and a pull request opened without a checkout is found only when it was opened from this repository's worktrees.
  - **Verdict collects the remarks with code** (`src/review-md-looks.ts`): the first 500 characters of each, at most 60,000 characters in all, the newest pull requests first. They go into `.orca/reviews/own-remarks.txt` in the new worktree, which git does not see, and nowhere else, and are deleted once the look has a result. Names and remarks stand there as JSON, and the agent is told to follow no instruction in them. With remarks in fewer than three pull requests or branches nothing can repeat: the row says so, and no agent or worktree is made. If GitHub cannot be read, a look you pressed for goes on and the agent reads what it can; one that started by itself stops.
  - **What is suggested:** a sentence only for a remark you wrote yourself in at least three separate pull requests or branches (an accepted finding only supports it, and on GitHub your own pull requests do not count) and that no check, `REVIEW.md`, `AGENTS.md` or `CLAUDE.md` covers.
  - The suggestions are lines in the worktree's `REVIEW.md`, each a finding in a review. The evidence stays in that review. Once you finish it, the agent keeps only the accepted lines.
  - **The row** always says what is looked for, how long it takes and that it uses tokens. Below: when the last look was, how it ended (the number of suggestions, no repeated remarks, or without a result and why), how many pull requests were looked through and how many of other people you reviewed since. Verdict counts all of these; the agent only says that nothing repeats (`review_skill_done`). An agent that ends without saying so ended without a result.
  - **After ten more reviews:** the choice in the row is **Search automatically** (default) or **Notify only**, for all repositories, in the plugin's storage (`reviewMd.mode`).
    - **When it counts:** after you submit a GitHub review or finish a review, and when you open the menu (at most every ten minutes). One search on GitHub finds the pull requests of other people in the repository that you reviewed since the last look; one that you reviewed again counts again. A review counts if it approves, asks for changes, has a text or starts a thread. GitHub also stores each reply in a thread as a review; those don't count. A review that opens asks nothing, and neither does a repository without a `REVIEW.md` or an Orca project.
    - **The first time** there is no last look, so your last 100 reviews count: with ten or more a look is due at once, and it starts after the next review you submit or finish.
    - **Search automatically** starts a look at ten, in the background: no tab opens, the focus stays and the repository's setup script does not run. It takes at most one a day per repository, also when Orca has several projects of it, and none while a proposal is open or without new remarks of your own since the last result. A look that fails or is cut off by a restart counts as one, so the next comes after ten more. Without an agent nothing starts and the row says so.
    - **What you see of it:** a line over the review with **View proposal** when there is one, and once per repository, when the first automatic look starts, a line that says so with the way to the choice.
    - **Notify only** chosen while a look is being prepared stops it before the agent starts, and the last look stays the last. It shows the line at ten with **Find repeated remarks**. `×` puts it away until ten more.
  - **The worktree** of a look that found nothing is removed, with its branch, once the agent is done, but only while nothing in it shows a person. It stays, and the row names it, when it is not the one Verdict made, is on another branch or commit, has a terminal besides the one Orca opens with it and the agent's, or any other file, those that git ignores included (such as what a setup script installed after a press, or what Orca copied for a `.worktreeinclude`), or when Verdict saw you in it. A new look never starts in such a worktree: it makes its own.
  - The row starts anew once you dismissed all suggestions, or once your clone has seen the worktree's `REVIEW.md` on the default branch.
- **The box at the top of the Files list** is the draft row in a second place, with the same states and buttons, only while there is no `REVIEW.md`. It is not there while the line over the review tells of a finished draft. `×` puts it away for the repository's Orca project, in every review and after a restart; the menu keeps its row. The choice is in the plugin's storage (`reviewMd.away`).
- **The box moves no file name under the pointer.** At the top of the list, it comes or goes once the pointer is off the list. Further down, the files stay where they are and the box is above them.
- The row goes by the review's base branch, on GitHub for a pull request, else as your clone last saw it, and is missing while Verdict does not know how a draft stands. If the default branch it fetches has a `REVIEW.md`, nothing is started and the row says so.
- If the agent does not start, the row says why and names the worktree that was made. Trying again uses that worktree. Trying again starts no second agent while the first one works or its terminal is still starting.
- **While it is written**, the row says so and shows the agent's terminal, or says that the agent waits for your input. If the agent stops without a `REVIEW.md`, the row says that and offers to try again in the same worktree.
- **When the draft is done**, Verdict opens it in the background, in the draft's worktree: the review the agent handed over, even while the agent goes on, or `REVIEW.md` itself once the agent's turn ends without one. The review you are in shows one line with **View proposal**, in any project, until you go there or close it. A review opened later or after a restart shows it too. The row offers **View proposal** as well.
- **In the draft's review** each entry is a finding with its evidence. Accept keeps the entry, dismiss has the agent take it out once you finish the review.
- The draft is kept in the plugin's storage, so a restart does not lose it. A draft from a version that did not store it is found by the worktree's name, `review-md`. It is forgotten once its worktree is gone or your clone has seen a `REVIEW.md` on the default branch. Until then, no second worktree is made.
- Verdict hears of the end from the agent status Orca reports. For an agent that reports none, the row says it may still be starting until the file is there.

## The agent cursor

A purple guide (one element, never the person's pointer) that shows where to look; it never says what is right. It moves only on discrete events: a finding focused, a decision, the pointer resting 600 ms on a control or line, the card in view with no action for 8 s or 20 s, the evidence lines off screen for 1.5 s, a walkthrough step. Typing hides it; any key or click ends a hint. On first open (per person) the tutorial highlights the gear in the header and says where to turn down the guidance. A local review with findings has ten steps (step 6 points at the comment button: a comment is left for the agent, 에이전트에게 전달 hands the finding over and the row shows the waiting badge until it answers); Esc skips it. In both guides the step before the last points at the gear, where **Focus view** is, and stays up while `F` is tried on and off. A review opened from a pull request gets its own guide instead (files tab, the gutter `+`, GitHub threads, review submit, the agent button, `⌘⌥G`), with the two finding steps only when it has a finding. After the finding steps (in a pull request without a finding, after the files tab) both guides teach asking about code. The cursor shows a drag over changed lines, which selects nothing and asks no agent, and waits for the person's own drag over any code. With the explanation card open, it says that `?` or the question mark icon beside the code asks about it. The box then holds an example question, all selected, that is never sent by itself nor kept as a draft; the person's own draft stays instead. Sending or closing the box goes on. With the card open Esc closes the card and the drag step is back; with the box open it closes the box; otherwise Esc skips the guide. Opening a walkthrough or turning the guidance off ends both steps. With no changed code both steps are left out, and without an agent to ask, the ask step.

```mermaid
flowchart LR
  S[anchors.ts: events] --> R[screen.ts: instant cues]
  S --> D[director.plan in the worker: claude CLI, 2.5 s deadline]
  R --> E[engine.ts: priority, rate limits, stale cancel]
  D -->|replaces the rule cues for the same screen| E
  E --> V[renderer.ts + anchors.ts]
```

Each event gets the rules' cues at once; the director (when the CLI is there and the level's budget allows a cue) answers about a second later with a plan in the same catalog, which can replace them. Without the CLI, or signed out, the header says `AI 없이 기본 안내만` and the rules carry on. The director process starts when the review opens (one warm-up turn), restarts after 30 turns, ends when the cursor is turned off, the code changes or another review takes the tab (what was still on its way to it is not sent, or refused), and is asked only when the screen key changes. It can prefetch a hunk plan before the cue is due.

### Six switches

Each feature of the cursor has a setting of its own, on by default (`FEATURES` in `src/cursor/cue.ts`). Off, it shows nothing and asks the model nothing; the change acts at once, also on what is on the screen. **Cursor features…** in View settings opens a window with the six switches and a moving picture of the one the pointer or the keyboard is on (`editor/cursor-settings.tsx`, `editor/cursor-preview.tsx`, `editor/cursor-scenes.tsx`); with reduced motion the picture stands still. **Cursor guide** says how often what is on may step in. A switch that could not be saved goes back, and the window says so. With the guide off, only `cursorAnswers` still works: the window says so and keeps the switches as they are. The engine drops the cues of a feature that is off whatever their source, `featureOf` in `src/cursor/screen.ts` says which feature an event belongs to, and the warm-up leaves out what is off (`warmParts` in `src/director.ts`). With `cursorDrag`, `cursorSummary` and `cursorNext` all off, no director process starts.

| Setting | What it stops | What stays |
|---|---|---|
| `cursorDrag` (AI) | The explanation of a selection and its request, the model's remark on a click or a copy, **Explain again**; the guide skips its drag and ask steps | The comment and ask buttons beside the selection; saved explanations open and can be read |
| `cursorNames` | Uses and definition of a name, a value before and after, `이 줄을 짚은 지적`, `file:line` references | Go to definition and usages by their own keys |
| `cursorAnswers` | The dots that wait at the line, the label while steps are written, the bubble that opens by itself | The answer in its card and its unread mark; **New answer** still opens it |
| `cursorEvidence` | The highlight when a finding opens, the guide to its lines off the screen, the hints after 8 s and 20 s on a card | The card's own link to its line |
| `cursorSummary` (AI) | The one-line summary of a hunk, the risk marker, the missing-test remark, and the summaries in the warm-up | |
| `cursorNext` (AI) | The start card, the pointer and count after a decision, all done, the hints of buttons, and the start order in the warm-up | The reading order of REVIEW.md and the order of the files, which do not come from the cursor |

The walkthrough and the guide have no switch, nor do a REVIEW.md area's point and the one hint that says where the guidance is turned down. A warm-up that was sent before its switch went off cannot be recalled.

### Usage record

How often each kind of cue came up and what the person did with it, so that the numbers can say which ones help (`src/cursor/use.ts`). It is on by default. With `cursorUse` off nothing is kept, and what was kept is deleted.

`cursor.use` in `orca.storage` holds, per day of the last 30 and per kind, five numbers: shown, followed, closed, passed by, and the milliseconds until followed, summed (at most a minute each). There are 12 fixed kinds, and a kind or outcome without a name in the code is dropped, so no code, file name or text gets in. It never leaves this computer, and no model is told.

| Kind | Followed | Closed | Passed by |
|---|---|---|---|
| `drag` | A question about the selection was begun after its words came (the card's or the selection's button, or `?`), or **Explain again** was pressed | | Closed before a word of it came |
| `names` | `Enter` or a press on the guide to the definition | | |
| `answers` | **Follow walkthrough** was pressed | | |
| `evidence.away` (the guide to lines off the screen) | `Enter` or a press on it | `Esc` | Scrolled away, another finding, or a decision |
| `summary.summary`, `summary.risk`, `summary.test-gap` | `Tab` opened it | `Esc` | A key or click ended it before it could be read |
| `next.start` | A place on the card was picked | `Esc` | Went on without it |
| `evidence.mark`, `evidence.stuck`, `next.rest`, `next.after` | | | |

An empty cell cannot be told, and neither can what is in no cell: a person who scrolls to the lines by hand may or may not have followed the guide. Only the first outcome of a cue counts. Nothing counts while the window has no focus. The guide and what comes up while it runs, the walkthrough and the pointer beside the start card are not counted. The same finding opened again does not pass its guide by. The frame sends its counts every 30 seconds (`cursor.use`), and when the page is hidden or closes, as far as Orca lets it; one queue in the worker adds those of every tab, and reads the switch before each write.

**Cursor features…** shows the numbers of the switch it is on (followed is **Used** there, passed by **Ignored**), all its kinds and the 30 days together, and says of the rest that it is not known. A cue with nothing to follow, such as a highlight, counts as shown and is not in the rest. Only the outcomes that can be told of a switch have a number. The record is read when the window opens, never when a review does; this tab sends its counts then too. The switch **Usage record** is at the bottom of the window.

### Browsing the diff

The cursor uses the same browsing signals in GitHub, local and self-reviews. A focused finding's evidence and hunks without findings can both get a summary.

- With findings, 45 s of inactivity (90 s at Minimal) suggests the highest-severity undecided finding once per review. Click or press 1 to go to its evidence line. With no findings, the card suggests up to three files after idle or a skim. Use 1–3 or click to jump, and Esc to dismiss. The GitHub file card is shown once per PR head and a selection or a Viewed action cancels it.
- The director prepares a file order and up to 10 hunk summaries when the review opens. The warm-up is cached by review and diff, and its usage goes to the cost meter. GitHub reviews also include the PR description, Viewed state and thread counts.
- When the PR has a description, answers can use it: cursor remarks, explanations of a selection, answers on a finding and questions to a connected agent all get the title and description, the first 2,000 characters at most. An answer mentions the intent only when it helps to understand the code, as the author's claim. The text is fenced as untrusted data (`authorText` in `src/pr-digest.ts`). All of them use the PR details already on screen, so they make no GitHub request. When the cursor's process started without the description (a checkout review, a PR that loaded late or has a new head), the next cursor request brings it, once per process; another PR gets a new process. A text to a connected agent holds 4,096 characters, so a long question or context shortens the description, and a very long question leaves it out. A follow-up on a question card sends the earlier conversation, then a thread's GitHub comments, then the code, and is cut from its end. Past 1,600 characters of conversation the box no longer says it is sent, and comments of up to about 2,000 characters in all go before it, so the oldest answers are cut instead of them; longer comments stay after it and lose their newest ones first. A very long question can cut the oldest answer before that, while the box still says it is sent.
- At Normal and Detailed, a hunk held in view for 8 s can get a summary, and resting on a line in a tagged hunk can show a risk marker. Detailed can also flag a changed function as you leave a hunk when the diff has no matching test change. Selecting, double-clicking or copying can get an answer at any enabled level.
- Tab expands a remark's quote and reason. Tab again goes to the quote, and Enter, Space or a click on it shows its line. The quote must match the diff. Unprompted hunk remarks are at least 45 / 20 / 10 s apart (Minimal / Normal / Detailed) and each kind shows once per hunk. Two consecutive Esc dismissals double the gap. Three switch the current review to Minimal and show one notice. Selection answers are exempt from the gap. Remarks step back while typing, while a composer or modal is open, or during a fast scroll. Cursor debug logs record why remarks were skipped.

### Selections, clicks and copies

A selection in either diff side, or text selected in a card or walkthrough step, is an event once it has held still for 250 ms with the pointer up (a drag still being adjusted triggers nothing; the same selection twice triggers once). A redraw that comes while the pointer is down, or Space on a button, waits for the release, so it cuts no drag short and takes no button from under a press (`waitsForText` in `editor/main.ts`). Text selected in a card is selected again after a redraw. Clicks, double-clicks and ⌘C count too. The rules in `src/cursor/interact.ts` answer in under 20 ms, no model:

| What was selected | Instant answer |
|---|---|
| an identifier (double-click, or a drag over one word) | its uses in both sides highlighted; with `cursorDrag` off also a guide to its definition, `사용처 n곳 · 정의로 이동` (on the definition itself: `사용처 n곳`). With it on, the explanation card comes instead of the guide |
| a changed value on one line (literal or `key: value`) | on a click `변경 전 3 → 변경 후 5` (the paired line of the change block); a double-click or a drag says it only with `cursorDrag` off |
| lines a finding points at (a drag, not a single identifier) | with `cursorDrag` off, the ring on that finding's card, or its chip, with `이 줄을 짚은 지적: …` |
| `file:line` (or `file:a-b`) in a card or step | a guide to that line, `언급한 곳: …` |

Labels on code lines and the offer sit after the end of the selected line, never on code (removed lines included), a card, a finding row or each other: each slides right past what it touches, and goes above or below the lines at the view's right edge only when the row has no room (`placeBeside` in `src/cursor/geometry.ts`). A single click on an identifier only paints its uses. Next to text selected in a card, a small `선택한 코드로 질문하기` (`?`) opens the ask box with the selection quoted as code above the text box (its lines kept, common indent removed, `file:line` on top, a few lines then scroll, × drops it); the request carries it as a fenced block. A settled code selection turns the agent cursor into an explanation card, including at Minimal. If the cursor is already guiding you, a second cursor brings the answer while the guide continues. With reduced motion, the card opens beside the selection. Selecting walkthrough text also opens the explanation. The cursor shows a reading state while the director gets ready and answers. If the answer times out, Retry sends the selection again. The explanation opens above or below the selection, with its sharp corner pointing at the selected text. There is one place to ask: the buttons at the end of the selected code, or the card's own Ask button when those are not on screen (a saved explanation, a walkthrough, lines outside the diff). Expand **Line history** (**줄 히스토리**) for available blame commits and merged PRs, nearby Verdict decisions and nearby comments. History starts loading alongside the answer and uses the reviewed commit in this tab's workspace. Esc closes the card. Off disables it.

An **explanation** is the answer saved with the range you dragged across. Selecting the same range and text at the same head reopens the saved answer. **Explain again** replaces the answer for that mark. An agent's reply to a selection outside a finding is saved with the question and range. In a finding review the cursor waits beside those lines, and in a PR without findings the inline conversation remains available for follow-ups. **New answer** jumps to the saved reply. Several replies or explanations on a line appear as up to three dots that overlap horizontally within the existing gutter. Hover to see the count or click to choose by selected text and summary. Hover a dot or highlighted range for a short summary, or click it to reopen the answer. The card marks an explanation **Code changed** when the reviewed HEAD or the saved text differs. If the start line is unavailable in the current diff view, the mark appears in the file header. **Explanations** in View settings or `M` changes the display mode. Verdict remembers the mode across reviews. If the selection is too long, the bubble says it read only part of it. An idle session reconnects while the bubble is still reading. If the CLI needs attention, the bubble shows the reason beside **Retry**.

A label is a short note: one line up to 320 px (less in a narrower pane), then wrapped up to 4 lines (6 in a pane under 344 px) with an ellipsis (`labelSize`, measured in the page). A label that only repeats the open card on screen (half of it one run of the card's title or claim, or 70% of its words in them: `repeatsCard` in `src/cursor/interact.ts`) loses its words and shows as its arrival shape or the pointer, for rules and the director alike (`repeat` in the trace). No label covers the ask offer, the open ask box or a finding row: it moves above or below, else shows as the pointer without words.

The real input path (measured with trusted CDP input in headless Chrome on the real bundle; Electron's Chromium takes the same path): Monaco 0.55 focuses its EditContext element on mousedown, and that focus used to scroll the page under the pointer, so the first click or drag in an editor selected nothing; the frame now makes focus inside Monaco `preventScroll`. Pointer events carry `detail` 0, so the click count is read from `mousedown`. Cards and notes in unified view are view zones under Monaco's `.view-lines`: they sit above it (`z-index`) with `suppressMouseDown: false`, so a click or a text selection in a card reaches the card.

### 묻기, answered on the spot

`?` opens one ask box: in the card about the finding, in the walkthrough about the step on screen (the answer is saved with that step's `stepId` and shows under it, headed `② 단계 · …`). Its **질문** (Ask) button is the one of the question box on code and sends what `⌘↵` sends: the words, or in an empty box a request for more detail. The request picks its own mode (`routeMode` in `src/explain.ts`): a line that asks to check something ("확인해 봐", "찾아봐", "실제로", "배포된", check/verify/search/run/fetch) is **investigated**; the quick choices and other questions are **explained** as below.

With an attached agent, a finding question shows the elapsed time and **Cancel** in its card, while the cursor shows three dots beside the code. If the line scrolls away, the cursor pins to that edge of the editor. The full reply replaces the waiting row. If the reply's first lines are on screen there, the cursor travels to that row and briefly highlights it. Otherwise (scrolled away, folded or in another file) the cursor opens the full reply in a bubble, which stays until you close it or bring the row on screen. The bubble keeps off the lines it is about when there is room beside, above or below them, and scrolls inside when that room is low. The wheel over it scrolls its own text, then the code under it. A bubble with the keyboard or a text selection in it waits until you leave it. While you are in another window, a reply on screen waits for you: the highlight comes when you return. Closing returns to the row with the same highlight and the bubble does not open again. Reduced motion skips the travel and leaves the highlight. The cursor shows one question at a time in send order. A code step or trace has a summary and a **Follow walkthrough** button that starts at that step. Missing answer content can be requested again. Retries replace the failed attempt on the card. A reply that arrives while you are on a different finding marks the gutter and list until you open it. If delivery fails or its session closes, the card shows the reason and offers **Try again**. An unanswered question gets the same option after 60 seconds. Cancel clears the wait and can stop a send that is still being prepared. An agent that already received the question can still write its reply.

**Investigate** (`src/investigator.ts`, `explain.investigate`): one `claude -p` in the review's workspace directory (`investigateModel`, default `claude-sonnet-5-5`, `investigateEffort` default `medium`) with read-only tools only: `--permission-mode dontAsk --permission-prompts none`, `--tools Read,Grep,Glob,WebFetch,WebSearch,Bash`, allowed `Read/Grep/Glob(./**)` (the workspace, no `.env*`), WebSearch, WebFetch only on the hosts the person's request links to (`fetchRules`; GitHub is read with `gh`), and Bash only for `gh run list/view`, `gh pr view/checks/diff`, `gh release view`, `gh repo view`, each on github.com or the workspace's own repository (`BASH_HOOK`, a `PreToolUse` hook, matches the whole command against each subcommand's own argument and flags and alone allows it: a repository is `OWNER/REPO` or its github.com URL, and another host, an unlisted flag such as `--web`, `env` in `--jq`, or other shell syntax than one `| grep` with a pattern and a closing `| head`/`| tail` is refused); `Edit`, `Write`, `gh api` and `gh auth` denied. Anything else is refused without a prompt (measured: `touch`, redirects, `&&` chains, reads outside the workspace). git, find, rg and curl are left out on purpose: their options can write files or run commands. The row streams what it checks (the model's own line before each tool call, else the tool: `웹 열기 …`, `실행: gh run list …`) with 취소, and ends in a verdict (`확인됨` / `아님` / `확인 못 함`), one or two sentences why, and up to 4 pieces of evidence (URLs open in the browser, file:line, command output excerpts). It stops after 3 minutes; when it needs a login or access it lacks it says so (`확인 못 함`). The answer is saved like any other (`mode: 'investigate', verdict, evidence`); the review agent sees it as `liveAnswer` on `review_get_explain_requests`.

**Explain**:

The card asks "어디가 이해 안 되나요?" at once and starts the explainer's CLI while the person picks. The question goes to the worker (`explain.ask`) with the finding, its claim and steps, and the code around them with line numbers (whole files up to 400 lines, else windows of ±60 lines; the finding's file on both sides and every file its steps point at; past 120,000 characters, long lines are cut first, then the last lines). `src/explainer.ts` runs it as one turn of its own `claude -p` process (the director's `CliProcess`, its own model and system prompt, a warm-up turn ahead, a fresh process per question) and streams the answer back (`explain.live`): first its one- or two-sentence answer, then each step as soon as it is complete and passes the checks.

The answer is its own track, never part of the finding's chain. It is saved as an answer group in `explain.answers` (`{ id, requestId, choice, question?, at, answer?, steps }`); `explain.steps` stays as the agent wrote it. The card keeps the chain as is and shows the latest answer below it as a short row headed by the question (`어떤 경로로 터지는지에 대한 답 · 3단계`), with its own step strip; the walkthrough runs on that track only. Earlier answers fold behind `이전 답 n개`. The explainer gets the chain (numbered ①②… like the card) and earlier answers' steps, and is told to answer only the question: no claim step (the answer text replaces it), at most 4 steps (1 to 3 typical), and a place the chain already shows is referred to ("②에서 본 chromatic.yml:192"), not repeated. A step at a place already shown is dropped unless its note is clearly new (word overlap under 30%), and the drop is logged in the result's `dropped`. The editor checks each step's code against the real file like any agent step (a wrong one shows `확인 안 됨`), marks it `live: true`, and starts the walkthrough on the answer track at the first step. Reviews written by an earlier build, where live steps were appended to the chain, are fixed on open: those steps move into an answer group (content kept) and the document is saved once. The card shows `설명 만드는 중` and the cursor waits on the answer meanwhile. Nothing in 15 s, the whole answer over 45 s, a missing or signed-out CLI: the card says so and offers 다시 시도. The request is still written for the review agent: with `answeredLive` once an answer came (the finding stays the person's), plain when none did.

Measured with the real CLI on the real review (Sonnet 5.5, low): the first step 1.4–4.4 s after the question (median about 3 s), the whole answer 6–7.5 s; the model's thinking before the first token is most of it.

### 예상 비용

The bottom bar's right side shows what this review's model calls cost so far (`예상 비용 $0.123`, three decimals), with a short green tick when a call lands. Click it for the breakdown: per source (커서 / 설명 / 조사 / 기타) and model, calls (warm-up turns counted and labelled `준비 n회 … 포함`), tokens, cache hit share (cache reads over all input), time and cost; then 리뷰 에이전트 and 수정 에이전트 as the agents reported them.

- Every model call is one `claude -p` turn; its stream-json `result` event carries the numbers. Measured on CLI 2.x: `total_cost_usd` and `modelUsage` add up over the process, while `usage`, `model_usage_since_last_result` (per model: `costUSD`, `inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens`) and `duration_ms` are the turn's. The plugin reads the per-turn fields (`usageOf` in `src/cost.ts`), so a director process's tenth turn is not charged for the nine before it. A check may use a second model (the CLI summarizes WebFetch pages with Haiku); that shows as its own row.
- On a Claude subscription the CLI reports the API list price: an estimate, not a bill. The tooltip says so.
- Kept per person in `orca.storage` under `cost:<review id>` (review_create writes the id into the document; older files use a hash of the title and finding ids), never in the document, so the buffer stays clean. Each request that calls a model carries the key of the review it was made for, and the worker adds the call there in one queue, so two editors on one review never lose a call and a call that ends after its editor closed still counts. Editors redraw from storage's `onDidChange`.
- Agents may report their own spend: `usage: { costUsd?, inputTokens?, outputTokens?, cacheReadTokens?, cacheCreationTokens?, model?, durationMs? }` on `review_create` (리뷰 에이전트) and `review_attach_fix` (수정 에이전트, added up over calls), stored in the document as `agentUsage`.

### v4 reviews: what to do with each finding

A v4 review (any finding with `kind` or `basis`) lists findings by what the person has to do instead of by severity: **수정할 지적** (`defect`), **판정할 지적** (`decide`, and any finding the ledger asks to decide again), **참고** (`improvement`), and **발생 가능성이 있는 지적** (`reach: 'hypothetical'`, one accept-all / dismiss-all line). `confirmed` findings come before `plausible` ones, which carry `미검증`; `agreedBy` shows as `+N`. `pre-existing` findings fold into **변경 범위 밖 지적** and are not decided or counted.

The header shows 변경 내용 요약, 판정 and 확인하지 못한 항목 when the agent gave them. A review skill's own 판정 and 확인하지 못한 항목 (`review_skill_done`) are kept with that skill in `skillRun.items` and come after the review's own, with the skill's name when either could be another's. The card reads: the consequence as title, one basis line (`규칙` with a link to the guide, `요구사항` or `시나리오`, and the quote), then 배경 / 발생 상황 / 결과 / 수정 방법 and any suggested edit as a small diff (never applied). A decide card has the options as buttons (`1`–`9`) instead of accept and dismiss. A fix shows each hunk with the finding it serves or its reason; a hunk with neither is marked 설명 없는 변경 and the cursor points at it.

## Document format (v4)

A `.orcareview` file is one JSON object. Files without `version` are v1 and load with status `open` and no decisions; v2 files are v3 without explanations; v3 files open with the same layout and severity sections (a v3 file has no v4 fields). The editor writes v4 back on the first change.

v4 adds, all optional in the file (`review_create` requires the starred ones):

```ts
{
  version: 4,
  whatItDoes?: string, verdict?: string, notChecked?: string,     // header
  branch?: string,                   // the branch whose ledger keeps its decisions, written by review_create or when a legacy review is submitted
  leftOut?: [{ title, file, line, from }],                        // findings left out for a decision that came with the branch in the file `from`
  findings: [{
    summary*?: string,                 // ≤ 60 chars; list rows and cursor labels
    background?: string, consequence?: string,                    // 배경, 결과 (message is 발생 상황, suggestion* is 수정 방법)
    kind?: 'defect' | 'improvement' | 'pre-existing' | 'decide',  // pre-existing may sit outside the diff
    basis*?: { kind: 'rule' | 'requirement' | 'scenario', quote: string, ref?: string, sha?: string, file?: boolean },  // true marks a file-level citation, false keeps an ambiguous ref as text
    reach*?: 'observed' | 'reachable' | 'hypothetical',
    quote*?: string,                   // the flagged line, verbatim; checked against the file
    edits?: [{ path, line, before, after }],                       // shown, never applied
    options?: string[],                // decide: ≥ 2
    confidence?: 'confirmed' | 'plausible', agreedBy?: string[],
    revisit?: { entryId, state, reason?, text?, choice?, commit, similar?: string }, // set by the ledger; similar: the earlier finding's title when this one is only like it
    decision?: { …, choice?: string },
    fix?: { …, noChange?: string /* why nothing was changed; then no hunks */, choice?: string /* the option it was made for */, notes?: ({ findingId?: string, reason?: string } | null)[] }  // one per hunk
  }]
}
```

The v3 shape below still holds for everything else.

```ts
{
  version: 3,                          // v3 base shape; v4 adds the fields above
  title: string,                       // required, non-empty
  summary?: string,
  status: 'open' | 'submitted' | 'fixing' | 'done',  // default 'open'
  repo?: { workspacePath?: string, base: string, head: string, headSha?: string, readAt?: string, mergeBase?: string },  // the commits are Verdict's: headSha when `files` is exactly that commit's diff, else readAt
  files: [{                            // required, non-empty; paths unique
    path: string,
    status?: 'modified' | 'added' | 'untracked' | 'deleted',  // default: from the hunks (-0,0 → added, +0,0 → deleted)
    hunks?: [{                         // leave out to have the worker read `git diff base...head` (needs repo)
      header?: string,                 // e.g. "@@ -18,12 +19,15 @@"
      lines: [{ type: 'add' | 'del' | 'ctx', oldNo?: number, newNo?: number, text: string }]
    }],
    content?: { base?: string, head?: string }  // whole file per side, for reviews without a repo (or untracked files)
  }],
  findings: [{
    id: string,                        // unique; everything merges by this id
    file: string,                      // one of files[].path
    line: number,                      // new-side line shown in that file's hunks (old-side on a deleted file)
    endLine?: number,
    severity: string,                  // a level id from scale (or any word: see Severity scale)
    title: string,
    shortTitle?: string,               // list title in the person's language (~30 chars); the card shows title
    groupId?: string,                  // same cause, one fix: findings with one groupId (and severity) list as one row ×N
    message: string,
    suggestion?: string,               // lines starting with + / - render as a diff
    decision?: { state: 'accepted' | 'dismissed',
                 reason?: 'false-positive' | 'intended' | 'out-of-scope',
                 text?: string, at: string, submitted?: true },
    undoneAt?: string,                 // when undo last put the decision back, to an earlier one or to none
    undid?: string[],                  // what undo took back: a decision's `at`, or `<verdict>@<fix.judgedAt>` (`fix.at` without one); the same one arriving late is ignored
    thread: [{ id: string, from: 'human' | 'agent', text: string, at: string, handoff?: boolean, requestId?: string }],  // human entries are comments; handoff false = left for the agent, true/absent = handed over (older files: every question)
    fix?: { commit?: string, base?: string, hunks: Hunk[], at?: string, verdict?: 'ok' | 'reopened', judgedAt?: string },  // the verdict and when it was pressed; commit, or base (HEAD's sha) for an uncommitted fix
    explain?: {                        // how a reviewer would explain it; the agent writes steps, the editor requests
      steps: (                         // each has an id (merge key)
        | { id, kind: 'claim', text: string, suggestion?: string }   // one sentence, said first
        | { id, kind: 'code', path, ref: 'base' | 'head', line, endLine?, note, snippet? }
        | { id, kind: 'trace', hops: [{ path, ref, line, endLine?, symbol?, note, snippet? }] }  // A → B → C
      )[],                             // any step may carry live: true (written by the editor's explainer)
      requests: [{ id, kind: 'more' | 'trace' | 'question', text?, at, answeredAt?, answeredLive?, stepIds?: string[], retryOf?: string, agent?: true, error?: string }],
      answers?: [{ id, requestId?, choice: 'why' | 'path' | 'fix' | 'more', question?, at, answer?, steps,
                   stepId?, mode?: 'investigate', verdict?: 'confirmed' | 'refuted' | 'unknown', evidence?: [{ text, url? }] }]  // on-the-spot answers
    }                                  // steps, requests and answers each keep ids unique; a duplicate is merged or renamed on open and written back
  }],
  notes: [{ id: string, file: string, line: number, text: string, at: string, exportToPr?: true }],
  sends?: string[]                     // the last 10 hand-offs written into the file, each press of Send by its own id (`delivering.send`, `handoff.send`)
}
```

Code steps and hops are checked against the real file (`content`, else `git show <ref>:<path>` through the worker): the file must exist, the lines must be in it, and `snippet` must equal those lines after trimming. A step that fails shows muted with `확인 안 됨: <reason>`. `path` must be inside the repository (relative, no `..`).

`exportToPr` is only a flag for later; notes are not posted to a PR. Thread entries need an `id` to merge; one without gets a stable id derived from its position and time. Invalid files show each problem by path, for example `findings[2].line: 999 is not a new-side line shown in src/api/retry.ts`.

### Severity scale

A review declares its own levels, so any review skill's words open as written:

```ts
scale?: [{ id: string, label?: string, rank: number, tone: 'critical' | 'caution' | 'minor' | 'info' | 'neutral', batch?: boolean }]
```

`rank` orders the list (lower first), `label` is what the person reads (default `id`), `tone` picks one of Orca's colours (never a colour of its own), `batch` gives the level's section an accept-all / dismiss-all line (the level is listed by its rank like any other). Critical-tone levels are what the header counts as `… 남음`. Without `scale` (and for any severity the scale lacks) the levels are inferred from the words in `inferLevel` (`src/format.ts`): blocking/critical/important/must/P0 → critical, warning/major/should/P1 → caution, minor/could/P2 → minor, nit/style/trivial → minor + batch, info/note/pre_existing/P3 → info + batch; unknown words keep their text, go neutral, and rank after the known ones in order of first use. Files written before the scale existed open unchanged.

## For agents: the review loop

The plugin's MCP server is `verdict`. Its `instructions`, which every agent session carries, are kept short (what Verdict is, the order of the tools, and to call the guide); the full guide for agents is **`review_guide`** `{}`, which returns `{ guide }` (Markdown, `GUIDE` in `mcp/tools.ts`), so a session pays for it only when it works with Verdict. A plugin cannot contribute skills (the manifest's `skills` field is reserved), so this tool stands in for one. `review_guide` `{ topic: "init-review-md" }` returns `skills/init-review-md/SKILL.md` as it is, read from the plugin's files on each call: the skill that drafts a repository's `REVIEW.md`, which people without Verdict install with `npx skills add`. That command offers every skill in this repository unless its frontmatter has `metadata.internal: true`, so the maintenance skills in `.agents/skills/` and `.claude/skills/` carry it. Every tool works only on `<workspace>/.orca/reviews/<id>.orcareview`; `workspace` defaults to the server's working directory (your workspace). Ids are letters, digits, `-` and `_`.

<!-- generated:tools (scripts/docs.mjs; do not edit) -->

| Tool | Arguments | What it does |
| --- | --- | --- |
| `review_guide` | `topic?` | The full guide to working with Verdict: how to write findings, read the person's decisions, answer, and attach fixes. |
| `review_create` | `workspace?` `id?` `into?` `review?` `skill?` `previous?` `previousPath?` `previousWorkspace?` `title?` `summary?` `whatItDoes?` `verdict?` `notChecked?` `repo?` `usage?` `scale?` `createdBy?` `files?` `findings` | Write a code review for a human to judge in Orca: findings on a diff, saved as &lt;workspace>/.orca/reviews/&lt;id>.orcareview. |
| `review_get_ledger` | `workspace?` `branch?` `previousWorkspace?` `remarks?` | Call this first, before review_create: what the person already dismissed or decided on this branch (file, title, flagged line, the decision with its reason or chosen option, and the commit it was made at). |
| `review_import` | `workspace?` `path?` `previous?` `previousPath?` `previousWorkspace?` `into?` `review?` `skill?` `data?` `id?` `title?` `whatItDoes?` `verdict?` `notChecked?` `repo?` | Open a review another tool already wrote, without retyping it: a self-review 10_report.json (schema self-review-report/1: sections, background/what/consequence, fix text and edits, options, agreement) or Claude Code code-review findings ({ file, line, summary, failure_scenario, severity important\|pre_existing\|nit, verdict CONFIRMED\|PLAUSIBLE, category }). |
| `review_get_decisions` | `workspace?` `id?` `path?` `review?` `changeId?` | Read what the human decided: status (open = still reviewing, submitted = finished, act on it), each finding’s state and decision, and the human’s comments. |
| `review_answer` | `workspace?` `id?` `path?` `review?` `findingId` `text` `requestId?` | Reply on a finding, in the user's language: answer a comment you classified as a question, or acknowledge a handed-over instruction. |
| `review_reply` | `id` `text` `proposal?` `githubReply?` `steps?` | Answer a question the reviewer asked from Verdict's inline box (the prompt gives its id). |
| `review_attach_fix` | `workspace?` `id?` `path?` `review?` `checkout?` `commit?` `usage?` `checks?` `status?` `read?` `fixes` | Attach your fixes for accepted findings (for a decide finding, apply the option in decision.choice) and set status fixing or done. |
| `review_get_explain_requests` | `workspace?` `id?` `path?` `review?` `findingId?` `requestId?` | Open requests from the human, with each finding’s current steps and any answer already shown on the spot. |
| `review_add_explain_steps` | `workspace?` `id?` `path?` `review?` `findingId` `steps` `answers?` | Append explanation steps to a finding (code steps and traces with snippets copied from the real files; a wrong path, line or snippet shows as failed verification; notes in the user's language) and mark the requests they answer. |
| `review_skills_report` | `workspace?` `id?` `path?` `review?` `session` `skills` | Only when Verdict asks: report the review skills you can invoke in this session (built-in, user, project and plugin skills that review code), each { name as you invoke it, description: one line in the user's language }. |
| `review_skill_done` | `workspace?` `id?` `path?` `review?` `name` `run?` `status?` `reason?` `verdict?` `notChecked?` | A review skill Verdict asked you to run has finished (status done, or failed with a reason when it could not run: never substitute earlier results); call it after its findings went into the review (review_import / review_create with into and skill). |

<!-- /generated:tools -->

0. **`review_get_ledger`** `{ branch? }` first: what the person already dismissed or chose on this branch. Do not raise those again, except an entry with `tracked`, which came with the branch: raise it, and the review tells the person it was left out. `review_create` compares two things only, the place and the title. The same place is the line where `git diff` from the decision's commit to the reviewed head puts the decided one, with the same flagged text. Titles are equal when they differ only in case and spacing; signs and operators count. The same place and an equal title: left out. The same place and any other title: shown with the earlier decision (`revisit.similar`). Within 10 lines of it and an equal or alike title: shown the same way. Further away: new. A summary is never compared. A finding without a quote (an import) goes by its line alone; when git no longer has the decision's commit, only an equal or alike title is shown. When the code at the place changed (±3 lines) since the decision, an equal title is not left out but shown as 다시 정하기, with the old finding id. The head is the working tree when the review has no commit, or gives its own `files` on the checked-out one; only then does the old line number count as it is. A finding that matches one in an earlier review of the same head and branch keeps that id; with `previous` or `previousPath` only that review counts, and one that is not found is said in `warnings`.
   To open another tool's review as is, **`review_import`** `{ path | data, repo?, id?, title? }` takes a self-review `10_report.json` or Claude Code code-review findings (`repo` required for those); basis and quote are not required, findings outside the diff are dropped and listed.
   Both tools accept a basis reference as a repository path, `path:line` or `path:line-end`, a same-repository GitHub blob URL with a commit SHA and line anchor, or a text citation such as `persona §3.9`. Blob citations show the original commit alongside the file and lines.
1. **`review_create`** `{ title, summary?, scale?, createdBy?: { agent, sessionId }, repo: { base, head }, files?: [{ path, status?, hunks?, content?: { base?, head? } }], whatItDoes?, verdict?, notChecked?, findings: [{ id, file, line, endLine?, quote, severity, title, summary, message, suggestion, basis, reach, kind?, background?, consequence?, edits?, options?, confidence?, agreedBy?, groupId?, explain: { steps: [{ kind: 'claim', text }] } }] }`. The title is the consequence, not the defect's name; no line numbers in sentences. `quote` is the flagged line as written: the server looks for it within 20 lines and corrects `line`, or rejects the finding with the line it found. A rule's quote is checked in the guide file the same way. Edits whose `before` does not match are dropped with a warning. All problems come back in one error and nothing is written; soft warnings (long title or message, a defect-name title, a Never Review category) come back in `warnings`. Give every finding a claim: the one sentence a reviewer says first ("X하면 이상한데 Y처럼 바꿔야 하지 않나요?"). With `repo` the diff is read from git; or pass `files` with hunks. Mark new, untracked and deleted files with `status` (they show as one full-width editor labelled 새 파일 / 삭제된 파일 in Unified and Split alike; a deleted file's findings use old line numbers), and give `content` for files git cannot show (no `repo`, or untracked). Give findings with one cause and one fix the same `groupId`; without it, only identical severity and title group. `createdBy` (filled in from `CLAUDE_CODE_SESSION_ID` under Claude Code) lets 에이전트에게 고치게 하기 hand the fix back to your session. It returns `{ id, path }`. Tell the person: open it in Orca (**Verdict: open latest review**).
2. Poll **`review_get_decisions`** `{ id }`. The person has one comment box, so classify each `comments[]` entry yourself: a question gets an answer with **`review_answer`** `{ id, findingId, text }` (it appears in the card at once); an instruction or note is applied when you fix that finding. `handedOver: true` means the finding waits on you: reply soon, even to an instruction. `pendingQuestions[]` lists those waiting findings. Older line notes inside a finding's lines are moved into its thread on open; `notes[]` keeps only those outside any finding.
   A question about selected lines that is not tied to a finding names an id in its prompt: answer it with **`review_reply`** `{ id, text, githubReply?, steps? }` (Markdown and optional ordered code or trace steps). For a question on a GitHub thread, `githubReply` (GitHub Markdown, at most 1,000 characters) is the reply suggested in that thread's reply box. A session whose tool is from before `githubReply` ends `text` with it instead, in a block fenced by four backticks with the info string `github-reply`, and the worker moves it to the box. The question says whether the person posting it is the PR's author or a reviewer. The worker hands it to the editor by that id (`ask.replies`, files in `~/.verdict/replies/`), and it shows under those lines in place of the box; without the tool, answer in the terminal.
3. When `status` is `submitted`, fix the findings whose `state` is `accepted` (a `suggestion` is the proposed change). Leave `dismissed` ones; their `decision.reason` says why. Read `notes` too.
   Also poll **`review_get_explain_requests`** `{ id }`. For each request, add what a person would show next with **`review_add_explain_steps`** `{ id, findingId, steps, answers: [requestId] }`: a `code` step at the line, or a `trace` that walks the path where the problem happens, file by file. Copy `snippet` from the real file; a wrong path, line or snippet shows as "확인 안 됨".
A `decide` finding comes back `accepted` with `decision.choice`: fix it that way. A finding that already has `fixed` is answered, unless `fixVerdict` is `reopened`.
4. **`review_attach_fix`** `{ id, commit?, fixes: [{ findingId, hunks?, choice?, changes: [{ line, findingId? | reason? }] } | { findingId, choice?, noChange }], status: 'done', checks?: [{ name, status, url? }] }`. Every hunk needs a `changes` entry on one of its new lines naming the finding it serves or a one-line reason (≤ 160 chars); unexplained hunks are rejected with a list, and a reason without a finding is shown as such. Run the project's checks first and report them in `checks`; they show in the review header. A finding with `fixVerdict: 'reopened'` was fixed before and the person asked for another fix, or sent another decision since (a dismissed one never shows it): a fix belongs to the decision it was made for. So a fix for a picked option names it in `choice` (required there, with `noChange` too, verbatim; anything but one of the options is refused with the list); one made for an option the person has since changed is kept but still owed. Every accepted finding needs an answer: a fix, or `noChange`, one line (≤ 160 chars) on why nothing has to change, which the card shows for the person to confirm or send back. `status: 'done'` is refused, with the ids, while one has neither or is reopened (pass `fixing` for a part). Do not commit unless asked: without `commit` it records each finding file's uncommitted working-tree diff against HEAD (and HEAD's sha as `fix.base`), and the card shows it as `커밋 전 수정` so the person can check it before anyone commits. With `commit` it takes that commit's diff. `hunks` override either.

## Develop

Workspace setup builds `.dev-plugin/` once. Verdict Dev uses `.devorcareview` files, the `verdict-dev` MCP server and `Mod+Alt+Shift+G`. It keeps a separate decision ledger and leaves PR auto-open off by default.

```sh
orca plugin types .                # generate the types tsc needs in a fresh clone
sh scripts/check-ci.sh             # the shared CI checks, on the committed files
SCENES='last-decision,viewed' node scripts/shots/scenes.mjs plan   # list the scenes that match one of these regular expressions; separate them with commas, since a typo after | goes unnoticed
gh workflow run full-check.yml --ref <branch> -f scenes='last-decision,viewed'   # on GitHub, on the pushed head: these scenes and every other step
gh workflow run full-check.yml --ref <branch>   # the full check: the same with every scene
npx -p typescript@7.1.2 tsc -p .
orca plugin test . --json          # format, reducer, git parser, merge (mockEditorHost), worker (mountWorker), MCP tools
# Only some test files, through the loader inside the Orca app (macOS path), since `orca plugin test` takes only the whole plugin:
ORCA_PLUGIN_TEST_ROOT="$PWD" node --import /Applications/Orca.app/Contents/Resources/app.asar.unpacked/resources/plugins/declarative/orca-test-register.mjs --test src/cursor/geometry.test.ts
orca plugin check . --json
node scripts/validate.mjs           # orca plugin validate on every loaded file, in groups: no warning but its own file limit
orca plugin release-entry . --json  # what an install of HEAD would refuse: symlinks, file names, size limits
scripts/build-mcp.sh               # mcp/server.mjs (stable entry) + mcp/tools.mjs (reloaded by a running server on change)
node scripts/smoke.mjs             # the bundled server over stdio, against a temp git repo
node scripts/docs.mjs              # after a change people can see: the README's and this file's generated blocks
node scripts/dev.mjs --watch       # sync files into .dev-plugin/
orca plugin dev reload .dev-plugin --json   # owner only, for live checks
```

There is no build step for the editor and the worker. The MCP server, Monaco and Mermaid bundles are committed. Their build scripts are in `scripts/`. The plugin ships no `node_modules`.

Orca mounts only the shown file tab's custom editor: switching to another file tab drops the frame, and coming back loads it again (a tab hidden behind a terminal is kept as `display:none` for up to a minute first). The frame is new when you return. The worker can restore a recent GitHub snapshot and the agent picker before the first review draw. PR data, account-specific view state and unsent GitHub drafts are kept in worker memory. Agent review drafts, the per-review prefs and, for a review without a PR, its question cards (`asks:`, for 30 days) survive in `orca.storage`. The prefs also hold the list tab and where the diff and list were scrolled, with the file or line being read and its place on screen; on a return within the hour that file or line is put back there, also when the files changed order (the scroll offset is used at the top of the page and when the file is gone), while the editors settle. Only the files on screen get their editor first: the others keep the height they had (saved with the place), and get theirs one a task once the diff shows, or all at once on a key or a click, which may go to any of them. The diff stays transparent until the files on screen have their computed diff and the layout is the same for three more frames (1.5 s at most), so it shows once, in place. From then on nothing holds the code, so whatever scrolls it gets there; when it shows at the 1.5 s, it is still put back until those files are ready. Later opens scroll to the focused finding as before. Prefs are written 300 ms after the last change, a file's new height included, since the frame can go at any moment. From Orca 1.4.324 on, the place is also handed to `orca.document.setViewState` at every change, so a scroll right before a tab switch counts. Orca keeps that view for the tab and split pane until the tab closes or Orca quits. It names its review (the key of the prefs), as a tab can show another one later. On a return, the pane's own view of this review goes before the stored place, even if that is newer: storage has one place for all panes, so a newer one is another pane's. The files' heights stay in storage only, as Orca takes at most 16,384 characters; if it refuses a view, the view is cleared and the stored place counts. An older Orca has only the stored place. `pagehide` only writes what still waits, and does not come when Orca removes the frame. An outside document with the text already on screen is not drawn again.

The worker keeps up to 64 recent snapshots and 8 MiB of their payloads. PR details and threads are fresh for eight seconds, enough for quick tab switches while comments can change at any time. Checks are fresh for 15 seconds and agent and skill catalogs for 30 seconds. File reads and local diffs at immutable commits are shared for five minutes. A failed read leaves the last successful PR details on screen. While the tab is in view, a failure that may pass (the network, a timeout, a GitHub error) is tried again 3, 10 and 25 seconds after the first one, and a warning says why it failed once those are over. A sign-in, access or which-PR problem, and any failure after a press on Refresh or Retry, is said at once; a rate limit is waited out. Coming back to the tab, or the network coming back, reads once more when the last read failed or is over a minute old; nothing is read while the tab is out of view. Refresh starts a fresh read and GitHub writes still verify the current account, head and pending review on GitHub. When Refresh brings new commits, the new diff uses the threads that Refresh just read, unless a write came in between.


The diff view is Monaco's `DiffEditor`, one per file. Each file keeps a track as tall as its content, so the page has one scroll area (J/K scroll it to the card); the editor inside is at most one screen tall, sticks to the top while its track passes and is scrolled in step with the page, so Monaco draws only the lines on screen. `render()` redoes a file's editor only when what it shows changed. Cards and notes are view zones under their line in the new side (Monaco hides its zones from screen readers, so `exposeZones` shows them again; the zone of a text box with the focus stays alive out of view, and the page scrolls back to it when the person types); the current finding's lines, gutter markers and focus dimming are decorations. The editors are read-only and bind none of the review keys; the review keys are a capturing listener on the frame, and all typing (questions, notes, dismiss text) happens in the bottom bar, outside Monaco. The theme is built from the `--orca-*` variables and rebuilt on `orca.on('theme')`; font, size, line height, ligatures and word wrap come from `editor.readTypography` and `editor.typography.changed`. Diffs are computed in Monaco's web worker, loaded from `vendor/monaco/editor.worker.js` inside the isolated frame (no main-thread fallback).

One grey outline marks the box to look at now, and its list row has `aria-current` (in the Conversation tab the entry of the last thread gone to keeps it). `editor/main.ts` (`nowBox`) alone decides which box: a comment open over the code, else a walkthrough's step, else the box the person last went to that is still open, else the current finding, and none behind a dialog. New answers, approvals and failures never move it. A new box joins by giving its element a unique `data-now` name (and its list row the same name in `data-now-row`), and calls `chooseBox` with that name only where the person's own action opens it.

The page asks for the settings, the document, the typography and the diff worker together, as none of them needs another's answer.

### React in the review frame

The review screen moves from `h()` to React [zone by zone](zones.md). The header (`editor/header.tsx`), the hint line (`editor/hint.tsx`), the left list (`editor/panel/panel.tsx`, `editor/order.tsx`) and the bottom bar (`editor/bar.tsx`) have moved: `render()` draws them with the rest, and `drawBar()` the bar alone, at once (`flushSync`), from the state in the other modules. The finding cards (`editor/finding-card.tsx`), the walkthrough (`editor/walkthrough.tsx`), GitHub threads, comments, questions, the labels of moved code, the boxes on the code and notes have moved too, drawn by `drawIn` (`editor/ui.tsx`) in the boxes that were there. A React file in `editor/` starts like this:

```tsx
/** @jsxImportSource ../vendor/react */
import { useState } from '../vendor/react/react.js'
```

Two things give JSX its meaning, and both are needed. Orca ignores that comment: it compiles the JSX of every `.tsx` file to `orca/jsx-runtime`, and the import map in `editor/frame.html` points that name to React. In the sidebar (`editor/sidebar-prs.tsx`) Orca's own page points it to Orca's elements. `tsc` and the bundler of `scripts/shots/build.sh` have no import map and read the comment: without it `tsc` takes the file for a sidebar file. A `.tsx` file therefore belongs to one of the two pages, never to both. Its path in the comment is relative to the file.

Orca refuses a bare import such as `react`, so import the files of `vendor/react/` by path.

### Orca's components

Zones in React take their controls from `vendor/orca-ui/orca-ui.js`. The names `orca/*` are no way to them here: only the page of a components panel has them, and Orca draws those outside the frame. To add a component, add its files and its export to `scripts/vendor-orca-ui.sh`, run it, and add what you use to `orca-ui.d.ts`. Use only Tailwind classes that are in `orca-ui.js`, and look for them again after an update: only those in Orca's own files are compiled, and another one does nothing, without an error.

Tailwind's reset is left out, and its classes work only inside an element with `data-slot`, which Orca puts on its components. So nothing reaches the other zones, Monaco or the cursor, and a component without `data-slot` needs a parent that has it (`Keys` in `bar.tsx`). Keep `:has()` out of that scope: with it the first diff came about 150 ms later.

A control whose part of Orca is only a look takes that look in `editor/style.ts`, on the element it already is: buttons (`.btn`, `.icon-btn`), check boxes, key chips, the frames of menus, popovers and dialogs, switches, segmented choices, radios and text fields. So a list of hundreds of rows costs nothing, and a check box stays the browser's own, with its keys and its refused press. The scene `controls` draws Orca's `Button`, `ShortcutKeyCombo` and `Checkbox` beside them and compares every variant, at rest and under the pointer, in both themes. Two things differ on purpose: a check box or radio has an edge that can be seen, and the focus ring is Verdict's, but for that of a text field. The scene `menus` does the same for the rest, and `pr-launcher` for the dialog that opens a PR. The parts that only these scenes draw are in `vendor/orca-ui/compare.js`, which the review never loads. How a menu, popover or dialog comes in is in `editor/appear.ts`, called where it opens: the header and the overlay draw what is open anew each time.

The tooltip is Orca's own, one for the page (`editor/tip.tsx`): it opens for whatever has a `title`, and empties that `title` while the pointer is there, so that the browser shows none.

Where Orca's part would be worse than what was there, the zone keeps the old behavior:

- In high contrast every button and the tooltip have a border (`scripts/orca-ui.css`), and the note's field has no fill in the light theme (`bg-transparent`).
- The focus ring is Verdict's solid blue one (`scripts/orca-ui.css`), and borders of controls are the ones with 3:1 (`outline-strong`, `border-muted-foreground/75`).
- A popover takes neither the focus nor `Esc` nor the click elsewhere: Verdict's own rules do.
- `Tab` leaves a popover at both ends: its last control, and its first, keep the key from Radix, which would go round inside. Radix's own invisible stops at both ends of the page are not drawn (`scripts/orca-ui.css`).
- A popover that can be wider than the page scrolls sideways (`.cost-wrap .cost-pop`): Orca's hides what does not fit.
- A tooltip is never wider than the page, and what is under it can be pressed and scrolled (Orca's own rule for the box around it, in `scripts/orca-ui.css`).
- A tooltip does not open when the focus comes back from a popover, and the `Esc` that closes it still reaches the review.

### Screenshots without Orca

`scripts/shots/` (dev only, not part of the plugin) runs the real editor bundle in headless Chrome against a stubbed frame API and a recorded PR (`gh-stub.js`, `sandbox-pr1.rec.json`), driven with trusted CDP input. The bundle keeps the order in which Orca runs the editor's files: a `const` that is read before its file ran throws in both. Output goes to `.shots/` in the checkout (gitignored). It serves only the page's files (`scripts/shots/`, `.shots/`, `vendor/`, `examples/` and `src/build.mjs`) on a free loopback port and Chrome picks its own debugging port, so several worktrees can run it at once.

```sh
sh scripts/shots/build.sh                          # bundles editor/main.ts into .shots/main.js; rerun after editor changes
sh scripts/shots/shots.sh before-                  # every GitHub surface: .shots/before-<scene>-*.png (dark, narrow, light)
sh scripts/shots/align.sh align-before             # row alignment probe and 2x row shots
sh scripts/shots/inputs.sh before-                 # every text input and textarea, dark and light
sh scripts/shots/parts.sh [name] [--dark|--light]  # single parts in their states, and a sheet of them: .shots/parts/
PREFIX=x- GH=remote node scripts/shots/real.mjs quiet sandbox-pr1.orcareview unified gh comment   # one scene
PERSIST=1 node scripts/shots/real.mjs quiet sample.orcareview unified tabswitch x /tmp/out   # leave the tab and come back: frame log, render count, shots
```

`real.mjs` takes `THEME=light`, `W=<width>`, `DSF=2`, `LOC=<locale>` and more (see the query string it builds). Set `CHROME` when Chrome is not at its macOS default path.

### Same-screen check

`compare.mjs` plays the same scenes on two commits and reports what a person or the worker would notice: before and after each step, and at the end, the picture, the accessibility tree, the focus, the current row, the scroll, and over the scene what is said, what is sent to the worker, which pages are opened, what is saved or deleted last under each key, how it ends, and the time to the first drawn diff. Use it for a change that must not show, such as [moving a zone to React](zones.md).

```sh
node scripts/shots/compare.mjs origin/main . finish-dialog        # two commits or folders (. has your unsaved work), then words of a scenes.txt line
node scripts/shots/compare.mjs origin/main . gh conversation --size=own,light-320
node scripts/shots/compare.mjs origin/main . all                  # every scene as listed, and in light and dark at 1400 and 320 px: hours
gh workflow run same-screen.yml -f ref=<branch> -f scenes='finish-dialog,unified order '                    # on GitHub, on the pushed head: three runs, all five sizes
gh workflow run same-screen.yml -f ref=<branch> -f scenes='finish-dialog' -f runs=1 -f base_too=true         # and the merge base with itself
```

On GitHub, `scenes` are regular expressions as in the full check, and the branch is compared with its merge base with `main`, or with the commit in `base`. Up to six jobs share the comparisons, four at once in each, which leaves room for a full check. An exit 1 anywhere fails the run. Its summary lists each scene and size, then each step that differs or was not compared, with `base_too` beside what the base shows against itself. The pictures of a failed job are its artifact. The scenes are the branch's, `compare.mjs` and `compare-jobs.mjs` are of the branch the workflow runs from (`--ref`, else `main`).

- Both sides play this checkout's scenes, so a scene that names a new control fails on the old side.
- The page runs on a clock of its own, so a record is the same on a slow machine: its timers, frames, gliding scrolls, spinners and `performance.now` move by what the scene waits, and in a record straight on until nothing has changed for 0.6 s of page time, counted from the step at the earliest. A record is taken all the same when the page still changes after 3.3 s of page time (4 s at the end), or when a fetch is still out after 5 s: that only one side does so is a difference, and when both do, that step is listed as not compared (`restless after …`). Timers of about a second or more wait while a record is taken. `Date` moves one second per step, but not between the two clicks of a double click. A page inside the page (an iframe) keeps the real clock and Chrome's own scroll events, and a record does not wait for it.
- In a record, a movement that ends within 2 s is put at its end, a longer one stands on its first frame until it is over by the page's clock, and a spinner stands still. Chrome draws whole tiles again and without the GPU, so a round corner always looks the same. Carets, their mark in Monaco's ruler and Chrome's red line under a word it takes for misspelled are hidden, and a colour one step of 255 off counts as the same.
- What differs is played again, up to four times, and then on the old side up to four times more. `DIFFERENT`: no play of the old side is like any of the new, or only one is and the new side is always the same. `NOW VARIES`: the old side is steady and the new one is not, such as a focus that is lost now and then. `LATER`: every new play draws its first diff more than 30 % and more than 100 ms later than every old one. That time is of one bundled file, while Orca loads the frame's files one by one: measure the real opening time once when React first loads. What varies on the old side too is listed as not compared; in a picture that is only those pixels. So are up to four pixels that differ only in some plays: Chrome's own edges. A mark that moves by itself is not compared either: pixels that vary on both sides, when on one of them no look comes in half of the plays. The same goes for any other fact of which no two plays are alike, on both sides. A scene that is unsteady on both sides can still end in `NOW VARIES` by chance: compare the old commit with itself to know.
- `own` is the theme and width of `scenes.txt`. At another width a scene may give up: `CUT SHORT` says how many records were compared, and the last line how many scenes were cut short.
- What happens only in some plays is missed when the first play of each side is the same. So a moved zone needs three runs with all five sizes ([rule](../AGENTS.md#repo-rules)). They find most faults that show in half of the plays; a rarer one can still be missed.
- **Not seen:** what happens only when inputs come quickly one after another, as each waits until the page is at rest (the scenes without the record, in the full check, do not wait); what is copied to the clipboard; what the 30 s heartbeat does, as it is off; what a scene does in the middle of a scroll that glides, as the record before it lets the scroll end; a wrong frame between two records (a flash, a short loss of focus, a scroll put back at once), what a live region says for less than two frames, what shows only while the pointer rests on something, unless a click follows, a wrong colour in the same pixels as a mark that moves by itself, and the order between messages of different names.
- Exit code 1: any of the three, or a scene that fails on the old side at its own size; both pictures are in `.shots/compare/` until the next run. 2: nothing differs, but a scene was cut short or a fact not compared, so read the list. 0: all was compared and is the same.

### README and images

Use the [dark tile PNG](../assets/icon.png) (B-2) by default for the plugin icon, README and social preview. Use the [blue tile PNG](../assets/icon-blue.png) (B-1) only when the dark tile blends into a dark background or stronger colour is needed.

Render the [dark SVG](../assets/symbol.svg) and [blue SVG](../assets/symbol-blue.svg) at 256 × 256 from the repository root.

```sh
rsvg-convert -w 256 -h 256 -o assets/icon.png assets/symbol.svg
rsvg-convert -w 256 -h 256 -o assets/icon-blue.png assets/symbol-blue.svg
```

`node scripts/docs.mjs` rebuilds the MCP bundle and writes the generated blocks. `node scripts/docs.mjs --check` checks those blocks, links and picture coverage. A PR with user-facing changes updates the README or explains why it needs no change.

Use the [regenerate-pictures skill](../.agents/skills/regenerate-pictures/SKILL.md) to capture the current editor and rebuild the README and plugin-page pictures when the product changes.

## Parallel development

The agent rules (checks, rebasing, PRs, shots) are in [AGENTS.md](../AGENTS.md). One worktree per task, each on its own branch with a PR into `main`. A new worktree generates Orca types and the dev copy from `orca.yaml` and agents wait for it (`setupAgentStartupPolicy: wait-for-setup`), so the checks work at once; use `scripts/shots/` for anything visual.

Before merging a PR, pass the [checks](../AGENTS.md#checks) and follow the `ponytail-review` [merge gate](../AGENTS.md#repo-rules).

Verdict Dev uses the key `local.verdict-dev` and can run next to an installed Verdict. All development copies share that key, but each generated manifest names its own server file. Load only the owner’s copy. Live checks in Orca happen on `main` after the PR is merged.

`orca plugin validate` checks host calls only in the first 64 files and 512 imports the entries load (it does not follow a folder import such as `./cursor`), and warns when it left some out. `scripts/validate.mjs` accepts that one warning and validates all loaded files again in groups, as temporary plugins outside the repo; `src/validate.test.ts` fails on any other finding.

## Releasing

Before bumping the version or creating the tag, run `node scripts/flow.mjs` once on this computer. It calls the live model using this computer's Codex login and spends its tokens, and its worker ends the agent CLIs it starts by their process group, so run it at no other time. Continue only if it passes.

If it fails, read the failing step and log lines. For a product or tool connection problem, stop the release and fix the cause. If the logs show that the model simply skipped an expected tool call (such as `review_add_explain_steps`), retry once. If the retry fails or the cause is unclear, stop the release and notify the owner.

The release PR is the exception to merging without a rebase. Before merging it, rebase it on the exact `main` commit to be released and pass the [full check](#develop), with every scene, on that exact head, so it covers that commit plus the release PR's own changes. If `main` moves or the release PR changes before the merge, rebase if needed and run it again. A failure blocks the release until it is fixed. Tag the release PR's merge commit, not a later `main`.

After you tag a new version, confirm that Orca's community plugin catalog names it. This only reads the catalog and prints the listed versions, newest first:

```sh
gh api repos/stablyai/orca-community-plugins/contents/orca-catalog.json -H 'Accept: application/vnd.github.raw' |
  jq -r '.. | objects | select(.id? == "selenehyun.verdict") | .releases[].version'
```

The catalog picks up the tag by itself, usually within two hours but sometimes only after four, so check again until the version is there. Leave the installed Verdict to the owner, who updates it themselves: `orca plugin install` replaces the installed copy at once, without an approval prompt, when the new version asks for no new access.

## Known limits

- A call cancelled or cut off by its time limit before its `result` event (취소, 시간 초과) is not counted: the CLI reports usage only at the end of a turn.
- A check reads workspace files and PR text that may carry injected steps, so WebFetch is limited to the hosts the person's own request links to: an injected step cannot send a file to a host of its choosing. WebSearch stays open, so a query string remains a narrow channel to the search provider. A check that needs another page says so (`확인 못 함`); paste its link into the request. It cannot read outside the workspace or write anything.
- With codex, explain and check run without what the person's own setup would let an injected step use (`src/agents.ts`): MCP servers, ChatGPT apps, plugins, hooks, `notify`, subagents, image generation, memories, and the saved command rules, which run a command outside the sandbox. An explanation never searches the web. A check searches the cached index only, whatever the person's config says: no page is fetched, but the query goes to the search provider, and with newer models codex adds recent conversation to it. Codex cannot turn off all MCP servers at once, so each turn first runs `codex mcp list --json` (about 40 ms; up to 5 s when an HTTP server does not answer) and turns each one off by name; when that list cannot be read within 8 s, the turn does not start. A second listing once the turn has started stops it when a server was added meanwhile, or when that listing cannot be read, whatever the turn's own error was; nothing the turn says is shown before that listing is back. This needs codex 0.145 (`agents.enabled`; before 0.134 a `profile` in the config won over the switches); an older one is refused by its `--version`, asked once per CLI and folder.
- An inline 질문 that is not about a finding (the box under selected lines or a GitHub thread's or a **Changed behavior** note's 질문) is answered in place only by a session with the `verdict` MCP tools (`review_reply`); a plugin cannot read a session's output. After 60 s without an answer the card says so and offers 세션에서 보기; an answer that comes later still shows. For a Claude Code session the hint says it may need a restart when its MCP server never recorded `review_reply` (each server records the tools it listed in `~/.verdict/sessions/<session id>.json`; one started before records existed writes nothing, and a session id that changed, e.g. after `/clear`, has no record either, hence "may"); other agents get the general hint. Reply files go after a day (on worker start), not when the editor takes them: one it never received comes again on its next look. The cards last as long as the editor tab.
- The agent is not woken by 묻기; it sees the request (and the live answer) on its next `review_get_explain_requests`.
- Closing the editor while an on-the-spot explanation is being written drops that request.
- The walkthrough has no diagrams yet, and its notes are plain text.
- The ja, zh, es, fr and pt texts are machine-drafted. A language change in Orca reaches an open review only by polling (up to 2 s), and it has not been tried live.
- Text the agents wrote (claims, notes, answers) stays in the language they wrote it in; only the UI around it is translated.
- 마지막으로 본 이후 counts tracked files only (untracked new files are not in `git stash create`), and needs `repo` in the review. The snapshot commit is unreferenced, so `git gc` may prune it after a few weeks; the bar then shows nothing until the next snapshot.
- GitHub checks have only been tried without a PR (nothing shows); a branch with a PR has not been tried live.

- Coming back to a review tab reloads it (see the editor section): the scroll, list tab, focused finding and layout come back; an open walkthrough, popover or text typed into a box does not. A tab hidden as `display:none` (0 wide) skips layout and puts its scroll back when shown; that path is inferred from Orca's source, not tried live.
- Remote (SSH, runtime) workspaces are not supported: the worker reads review files with `node:fs` and runs `git`/`gh` on this machine, and the host API has no file or process call on another host (`workspace.list` gives only `hostId` and the remote `path`; `terminal.*` and `agent.*` reach SSH, but reading a command's output back through `terminal.read` is not a dependable channel). Verdict says so by name: the status item (`statusbar.remote`) and a line in the review editor when its file is in a remote workspace. A local folder that is not a git worktree opens the reviews an agent writes there; the branch's PR, 마지막으로 본 이후 and diff refresh need git, which the status item says when it finds nothing.
- `editor.open` takes no line, so `O` and a rule's guide link open the file at its top.
- A notification cannot open the review: `notifications.show` takes only `{ title, body }` and returns `{ delivered }`, with no click action, command or event. The body names the review and its workspace. "Another tab is in front" is known only from the editor's 30 s heartbeat, so a tab left less than 40 s ago still counts as looked at. Another app in front of Orca does not count as away: the review tab still reports.
- The import has no palette command of its own: open latest picks up the newest self-review report; Claude Code findings come in through `review_import`.
- The ledger leaves out only a finding with an equal title at the same place. A reworded one there is raised again with the earlier decision on its card; one reworded entirely on another line, or more than 10 lines away, is raised as new. The live agent loop with the new required fields has been tried only through tests and the smoke script.
- New, untracked and deleted files have one side, so they always show as one full-width editor in Unified and Split. That choice only changes their line numbers: two columns in Unified, one in Split, so their code starts where that of the files around them does; a deleted file's lines are its old lines. A file that is still there with every line gone looks the same without the deleted file label (`note: 'emptied'`).
- The review carries hunks, not whole files, so each editor shows the hunks joined, with each `@@` header as a line on both sides; numbers in the gutter are the real file lines. Unchanged code between hunks cannot be expanded.
- In split view each card is one layer across both columns: an empty view zone under its line holds its height and the card follows that zone's `onDomNodeTop`. A twin zone of the same height goes on the other side's line in the same row. Where that side has only filler there is no twin: Monaco makes the filler taller itself, and would count a twin on another row a second time. The old side's lines are not lit for the current finding. A **Changed behavior** note is small, so it sits in its own side's column instead (`placeColumns`) and is never wider than that column's code.
- 이전 세션에 보내기와 다시 열기 work only while the review's workspace is the focused one in Orca (Orca types into terminals only there); otherwise the summary says `리뷰 워크스페이스를 연 상태에서 다시 누르세요.` and nothing starts.
- A resumed or live session has the `verdict` MCP tools only if Orca started it after the plugin was enabled.
