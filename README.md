# Verdict

Judge an agent's code review inside [Orca](https://www.onorca.dev). An agent writes its review through Verdict's MCP tools. You go through the findings on the diff and accept, dismiss or question each one. The agent then reads your decisions back and fixes what you accepted.

You can also [review a GitHub pull request](#review-a-pull-request) yourself in the same view. Verdict posts nothing to GitHub by itself: only what you post in a pull request goes there.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/screenshot-light.png">
  <img src="assets/screenshot-dark.png" alt="Verdict showing a sample review of an ApiClient retry change: the findings on the left, and the open finding's card under its lines in a split diff">
</picture>

_The sample review `examples/sample-en.orcareview`. Verdict uses Orca's language: English, Korean, Japanese, Simplified Chinese, Spanish, French or Portuguese._

## Install

```sh
orca plugin install selenehyun/orca-verdict --approve ap1-39e85ace3d2d37662701d77a1858e076
```

This one line installs Verdict and approves it. The fingerprint is for v0.3.0. Orca ties an approval to this exact version, its files and the access it asks for, so the fingerprint changes with every release. The command installs the newest release, while this page describes `main`, which can be ahead of it: the [v0.3.0 README](https://github.com/selenehyun/orca-verdict/blob/v0.3.0/README.md) describes that version.

Verdict runs its own code (a worker, a custom editor and an MCP server). Orca always asks you to approve plugins that run code; this is on purpose. To see the access list first, run the command without `--approve`. Orca prints the access it would grant and the exact approve command, and installs nothing. "Nothing was installed" is expected there, not an error.

After you approve it, leave the plugin enabled. Then start a new agent session, or restart one, so that the agent gets the `verdict` MCP server.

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
2. You open the review: the status bar item, the command below, or the `.orcareview` file in `.orca/reviews/`. Accept (`A`), dismiss (`D`) or comment (`C`) on each finding. `E` walks you through it step by step in the code, and `?` asks about it or has it checked on the spot.
3. Press `⌘↵` and hand it to the agent. There is nothing to save first: Verdict writes your decisions to the file and passes them to the session that wrote the review, reopens it, or starts a new agent.
4. The agent fixes the accepted findings and calls `review_attach_fix`, explaining every changed hunk, or saying in one line why a finding needs no change. Its answer shows up in the same review for you to confirm or send back. If the agent stops part way, the send button asks it again.

Save with `⌘S` while you review and the agent can answer your comments, in the card, before you finish. If you are elsewhere in Orca when it answers, attaches a fix or finishes a new review round, you get a desktop notification, as you do when a skill run waits for you to open its workspace.

**Review skills** in the header runs the review skills your agent session has, such as `code-review`, and puts their findings into the open review. If a run stops, it says why.

To try the editor without an agent, open `examples/sample-en.orcareview` in Orca.

## Review a pull request

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/pr-light.png">
  <img src="assets/pr-dark.png" alt="Verdict showing a sample pull request: the changed files and GitHub threads on the left, and a thread with a pending reply under its lines in a split diff">
</picture>

Run **Verdict: open pull request…** and paste a PR's URL or number. You can view it without a checkout or open it as a local worktree. When Orca creates a workspace for a PR's branch, its review opens there by itself.

- Comment on lines or files, reply to and resolve threads, and mark files as viewed. These are the PR's own threads and marks on GitHub.
- A comment stays pending until you submit the review, unless you choose to post it now. You submit as a comment, an approval or a request for changes.
- Select lines to ask an agent about them; the answer shows under the lines.
- When the PR gets new commits, **Refresh** moves the review to the new head, keeps your decisions and text, and marks any suggested edit or note whose place it could not confirm.

The **agent cursor**, a second pointer that never moves yours, shows where to look. In a PR nobody has started on, it suggests which files to begin with. `L` changes how often it steps in, or turns it off.

## Commands

<!-- generated:commands (scripts/docs.mjs; do not edit) -->

| Command | Shortcut |
| --- | --- |
| **Verdict: open latest review** |  |
| **Verdict: open pull request…** | `⌘⌥G` (`Ctrl+Alt+G` on Windows and Linux) |
| **Verdict: finish** |  |

<!-- /generated:commands -->

The keys for reviewing are in the [key table](docs/reference.md#using-it).

## MCP tools

Agents that Orca launches get the `verdict` MCP server. Its instructions are short; the agent fetches the full guide with `review_guide` when it starts working with Verdict. The tools:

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
| Agent cursor: how often it steps in | `quiet` | `off`, `quiet`, `normal`, `active` |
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
| Hand to agent: new agent | `claude` | text |
| Open the PR's review in a new workspace | on | on, off |
| Agent cursor: record director traces | off | on, off |

<!-- /generated:settings -->

## How the MCP server is found

Orca starts a plugin's MCP server with the manifest's `command` and `args`, unchanged, in the agent's working directory. It does not fill in the plugin's folder. So each time Verdict's worker starts, it writes the absolute path of its `mcp/server.mjs` to `~/.verdict/mcp-server`. The manifest's `node -e` launcher reads that file. If the file is missing, the launcher exits with a message that tells you to enable the plugin once. Verdict Dev uses its own pointer at `~/.verdict-dev/mcp-server`.

## Developing Verdict

Run `node scripts/dev.mjs` and then `orca plugin dev reload <repo>/.dev-plugin`. Workspace setup builds the copy once. Use `node scripts/dev.mjs --watch` to mirror edits into it.

Verdict Dev runs alongside Verdict with `.devorcareview` files, the `verdict-dev` MCP server, and `Mod+Alt+Shift+G`. It keeps a separate decision ledger and leaves PR auto-open off by default.

There is no build step for the worker or the editor. Two bundles are committed: the MCP server (`scripts/build-mcp.sh`) and Monaco (`scripts/vendor-monaco.sh`).

```sh
orca plugin types .     # once in a new clone: the types tsc needs
sh scripts/check.sh     # every check, before pushing
node scripts/docs.mjs   # updates this README's generated parts and images
```

The single steps are in the [reference](docs/reference.md#develop), and the rules for changes in [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE). Monaco Editor in `vendor/monaco` is under its own MIT license (`vendor/monaco/LICENSE`).
