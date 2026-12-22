# Verdict

Judge an agent's code review inside [Orca](https://www.onorca.dev). An agent writes its review through Verdict's MCP tools. You go through the findings on the diff and accept, dismiss or question each one. The agent then reads your decisions back and fixes what you accepted.

You can also [review a GitHub pull request](#review-a-pull-request) yourself in the same view. Verdict posts nothing to GitHub by itself: only what you post in a pull request goes there.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/screenshot-light.png">
  <img src="assets/screenshot-dark.png" alt="Verdict reviewing an ApiClient retry change, with the findings list on the left and the selected finding explained beside the code">
</picture>

_The sample review `examples/sample-en.orcareview`. Verdict uses Orca's language: English, Korean, Japanese, Simplified Chinese, Spanish, French or Portuguese._

## Install

```sh
orca plugin install selenehyun/orca-verdict
```

Orca selects the newest release tag. Verdict runs a worker, a custom editor and an MCP server, so Orca shows the access it would grant and prints the command to run with `--approve`. Review that access before running the printed command. The fingerprint belongs to the selected release and changes with each version.

After you approve it, leave the plugin enabled. Then start a fresh agent terminal in that workspace so the agent gets the `verdict` MCP server.

## Get started

On first use, Verdict opens a tab where you can open a GitHub pull request or ask an agent to review your changes. Reopen it with **Verdict: get started**.

## Requirements

<!-- generated:requirements (scripts/docs.mjs; do not edit) -->

- Orca `>=1.4.276`.

<!-- /generated:requirements -->

- A workspace on this computer. Verdict cannot open reviews in a remote (SSH) workspace, and says so there.
- Node.js on `PATH`. Orca starts the MCP server with `node`.
- For pull requests, the [GitHub CLI](https://cli.github.com) (`gh`), signed in.
- A signed-in [Claude Code](https://claude.com/claude-code) CLI (`claude`) for the extras that run on the spot: the agent cursor's director, "explain" and "check". Verdict looks for `claude` on `PATH`, then in `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin` and `/usr/local/bin`. You can also set the path in settings. The `codex` CLI (0.145 or newer) also works for explain and check; it runs there without your own MCP servers, apps, plugins, hooks and saved command rules. A check may search the web, so its search queries can leave your computer. With some Codex models a search also sends recent text of the check, which can include code it has read.
  Without a signed-in CLI, reviewing still works. The editor says the CLI is missing or signed out, the cursor falls back to its built-in rules, and explain and check are not available.

## Judge an agent's review

Start it with a prompt like this:

> Review this branch with the verdict MCP tools, then tell me to open it in Orca.

1. The agent reads what you already decided on this branch (`review_get_ledger`), so it does not raise it again. Then it writes the review with `review_create`, or brings in an existing self-review report or Claude Code review with `review_import`.
2. Open the review from the status bar, the command below, or the `.orcareview` file in `.orca/reviews/`. The selected finding opens below its code, with the affected lines highlighted and the range in the card header. Accept (`A`), dismiss (`D`) or comment (`C`) on each finding. Press `E` to follow the finding through its code. The agent cursor moves to the lines for each step, and the step's explanation appears beside them. Press `?` to ask about the finding or have it checked on the spot. For questions sent to an attached agent, the cursor waits beside the code and opens the full reply there. Close the bubble to find the reply in the card, where you can also see the elapsed time while waiting. In a walkthrough, these appear under the step where you asked.
3. Press `⌘↵` to see the review summary. Press Enter to go to the first undecided finding, open the next unchecked file, or send when ready. Verdict saves your decisions before it sends them. After a successful handoff, the finish dialog stays open if Verdict couldn't keep your dismissals or choices for the next review. It warns that dismissed findings can appear again.
4. The agent fixes the accepted findings and calls `review_attach_fix`, explaining every changed hunk, or saying in one line why a finding needs no change. Its answer shows up in the same review for you to confirm or send back. If the agent stops part way, the send button asks it again.

Drag a finding card's bottom edge to set its height for that review. Double-click the edge to restore automatic height.

Save with `⌘S` while you review and the agent can answer your comments, in the card, before you finish. If you are elsewhere in Orca when it answers, attaches a fix or finishes a new review round, you get a desktop notification, as you do when a skill run waits for you to open its workspace.

Use the arrow beside **Open agent** to choose which Orca agent starts for a question, fix hand-off, or review job. Choose a model and effort when Orca offers them. You can browse the list before checking out a PR. The chip focuses an agent that is already running in the workspace.

**Review skills** in the header runs the review skills your agent session has, such as `code-review`, and puts their findings into the open review. The review shows when findings are being imported and why an import failed.

If an open review gets behind the file on disk, **Reload from disk** opens the current version and keeps the previous tab contents in a draft file when they differ.
Unsent questions, comments and dismiss notes stay on this computer. When you reopen the same agent review file, matching boxes return and other drafts are available to copy or discard. If you leave a tab before a submission finishes saving, Verdict can restore its edits when you reopen the same review file and offers anything it cannot safely restore as text to copy or discard.

To try the editor without an agent, open `examples/sample-en.orcareview` in Orca.

## Review a pull request

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/pr-light.png">
  <img src="assets/pr-dark.png" alt="Verdict showing a sample pull request: the changed files and GitHub threads on the left, and a thread with a pending reply under its lines in a split diff">
</picture>

Run **Verdict: open pull request…** and paste a PR's URL or number. You can view it without a checkout or open it as a local worktree. When Orca creates a workspace for a PR's branch, its review opens there by itself; if the branch may belong to more than one PR, you pick which.

- The review-order bar shows where to start and what you’ve seen. Open the change map to follow connections between files. Point to a file or focus it with the keyboard to highlight its connections. In narrow windows, the map lists those connections as text. The grouped **Files** tab follows the same order.
- Comment on lines or files, reply to and resolve threads, and mark files as viewed. On a finding, `C` opens a GitHub comment with a short description of the problem and a suggested fix when available. Accept it with `Tab` and edit it before posting.
- Select a thread in the sidebar to jump to its comments. For a thread on a diff line, this opens the file and exits any walkthrough. To reply to or reopen a resolved thread, open the PR in a worktree.
- A comment stays pending until you submit the review, unless you choose to post it now. You submit as a comment, an approval or a request for changes.
- Select lines to ask an agent about them; the answer shows under the lines, with clickable citations, a walkthrough for multiple locations, and inline Mermaid flowcharts and sequence diagrams.
- When the PR gets new commits, **Refresh** moves the review to the new head, keeps your decisions and text, and marks any suggested edit or note whose place it could not confirm.

The **agent cursor** shows where to look without moving your pointer. It can suggest where to start and summarize the diff as you browse. Drag across code to get an **Explain**, a saved answer about the selection and how the surrounding code uses it. If the selection is too long, the bubble says it read only part of it. An idle session reconnects while the bubble is still reading. If the CLI needs attention, the bubble shows the reason beside **Retry**. Ask a question on a selection outside a finding to keep the reply at those lines. Open it from **New answer** or from its dot in the gutter. When a line has several answers, click the stacked dots to choose one. Use **Explains** in the toolbar or press `M` to cycle through dots, highlight and off. The cursor uses **Detailed** by default. Choose **Minimal** or **Off** from **Cursor guide** in the header, or press `L` to cycle levels.

## Commands

<!-- generated:commands (scripts/docs.mjs; do not edit) -->

| Command | Shortcut |
| --- | --- |
| **Verdict: get started** |  |
| **Verdict: open latest review** |  |
| **Verdict: open pull request…** | `⌘⌥G` (`Ctrl+Alt+G` on Windows and Linux) |
| **Verdict: finish review…** |  |

<!-- /generated:commands -->

The keys for reviewing are in the [key table](docs/reference.md#using-it).

## MCP tools

The agent picker shows when an agent needs the `verdict` MCP server enabled or answers in its terminal. Its instructions are short; the agent fetches the full guide with `review_guide` when it starts working with Verdict. The tools:

<!-- generated:tools (scripts/docs.mjs; do not edit) -->

`review_guide`, `review_create`, `review_get_ledger`, `review_import`, `review_get_decisions`, `review_answer`, `review_reply`, `review_attach_fix`, `review_get_explain_requests`, `review_add_explain_steps`, `review_skills_report`, `review_skill_done`

<!-- /generated:tools -->

Their arguments, the full loop and the file format are in [docs/reference.md](docs/reference.md#for-agents-the-review-loop).

## Settings

Find these under Settings → Plugins → Verdict. The [reference](docs/reference.md#settings) says what each one does.

<!-- generated:settings (scripts/docs.mjs; do not edit) -->

| Setting | Default | Values |
| --- | --- | --- |
| Default diff layout | `unified` | `unified`, `split` |
| Agent cursor: how often it steps in | `active` | `off`, `quiet`, `normal`, `active` |
| Agent cursor: colour | `purple` | `purple`, `blue`, `teal`, `green`, `amber`, `orange`, `pink`, `accent` |
| Agent for the plugin's own calls | `auto` | `auto`, `claude`, `codex` |
| Agent cursor: director model | `recommended` | text |
| Agent cursor: director effort | `low` | `low`, `medium`, `high` |
| Explain on the spot: model | `recommended` | text |
| Explain on the spot: effort | `low` | `low`, `medium`, `high` |
| Check on the spot: model | `recommended` | text |
| Check on the spot: effort | `medium` | `low`, `medium`, `high` |
| claude CLI path | empty | text |
| codex CLI path | empty | text |
| Agent to open | empty | text |
| Open the PR's review in a new workspace | on | on, off |
| Agent cursor: record director traces | off | on, off |

<!-- /generated:settings -->

## How the MCP server is found

The installed Verdict worker writes its server path to `~/.verdict/mcp-server` when Orca starts it. Verdict Dev's generated manifest points straight to its own server. If a Claude session is missing the server, enable it for Claude and the workspace in Orca's MCP Servers settings, start a fresh Claude terminal there, and check `/mcp` before refreshing **Review skills**.

## Developing Verdict

Run `node scripts/dev.mjs` and then `orca plugin dev reload <repo>/.dev-plugin`. Workspace setup builds the copy once. Use `node scripts/dev.mjs --watch` to mirror edits into it.

Verdict Dev runs alongside Verdict with `.devorcareview` files, the `verdict-dev` MCP server, and `Mod+Alt+Shift+G`. It keeps a separate decision ledger and leaves PR auto-open off by default.

There is no build step for the worker or the editor. The MCP server, Monaco and Mermaid bundles are committed. Their build scripts are in `scripts/`.

```sh
orca plugin types .     # once in a new clone: the types tsc needs
sh scripts/check.sh     # every check, before pushing
node scripts/docs.mjs   # updates the generated tables and tool list
```

The single steps are in the [reference](docs/reference.md#develop), and the rules for changes in [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE). [Monaco Editor](vendor/monaco/LICENSE), [Mermaid](vendor/mermaid/LICENSE), and [Orca’s bundled agent icons](vendor/orca-agent-icons/LICENSE) carry their own MIT notices.
