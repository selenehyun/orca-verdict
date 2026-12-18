# Verdict

Judge an agent's code review inside [Orca](https://www.onorca.dev). An agent writes its review as a `.orcareview` file through Verdict's MCP tools. You go through the findings on the diff and accept, dismiss or question each one. The agent then reads your decisions back and fixes what you accepted. Nothing is posted to a pull request.

![Verdict showing a sample review of an ApiClient retry change](docs/screenshot.png)

_The sample review from `examples/`, shown in Orca's Korean UI. Verdict uses Orca's language: English, Korean, Japanese, Simplified Chinese, Spanish, French or Portuguese._

## Install

```sh
orca plugin install selenehyun/orca-verdict --approve ap1-39e85ace3d2d37662701d77a1858e076
```

This one line installs Verdict and approves it. The fingerprint is for v0.3.0. Orca ties an approval to this exact version, its files and the access it asks for, so the fingerprint changes with every release.

Verdict runs its own code (a worker, a custom editor and an MCP server). Orca always asks you to approve plugins that run code; this is on purpose. To see the access list first, run the command without `--approve`. Orca prints the access it would grant and the exact approve command, and installs nothing. "Nothing was installed" is expected there, not an error.

After you approve it, leave the plugin enabled. Then start a new agent session, or restart one, so that the agent gets the `verdict` MCP server.

## Requirements

- Orca `>=1.4.276` (`engines.orca` in `orca-plugin.json`).
- Node.js on `PATH`. Orca starts the MCP server with `node`.
- A signed-in [Claude Code](https://claude.com/claude-code) CLI (`claude`) for the extras that run on the spot: the agent cursor's director, "explain" and "check". Verdict looks for `claude` on `PATH`, then in `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin` and `/usr/local/bin`. You can also set the path in settings. The `codex` CLI also works for explain and check.
  Without a signed-in CLI, reviewing still works. The editor says the CLI is missing or signed out, the cursor falls back to its built-in rules, and explain and check are not available.

## How an agent creates a review

An agent that Orca launches gets the `verdict` MCP server. Its instructions are short; the agent fetches the full guide with `review_guide` when it starts working with Verdict. The loop is:

1. `review_get_ledger` shows what you already decided on this branch, so the agent does not raise it again.
2. `review_create` writes `<workspace>/.orca/reviews/<id>.orcareview` with the findings and the diff from git. Each finding has a title that says the consequence, the line it flags (quoted exactly), a severity and a suggestion. `review_import` turns an existing self-review report or a Claude Code review into a review.
3. You open the review in Orca: the status bar item, the **Verdict: open latest review** command, or open the file. Then you decide on each finding. You save with `⌘S`, then finish with `⌘↵`.
4. Meanwhile the agent polls `review_get_decisions`. It answers questions with `review_answer` and handles explain requests with `review_get_explain_requests` / `review_add_explain_steps`.
5. Once the review is `submitted`, the agent fixes the accepted findings. It calls `review_attach_fix` and explains every changed hunk. The fix then shows up in the same review for you to check.

You can start it with a prompt like this:

> Review this branch with the verdict MCP tools, then tell me to open it in Orca.

The tool descriptions explain every field. The full loop and the file format are in [docs/reference.md](docs/reference.md).

To try the editor without an agent, open `examples/sample.orcareview` in Orca.

## Settings

Find these under Settings → Plugins → Verdict.

| Setting | Default | What it does |
| --- | --- | --- |
| `defaultDiffMode` | `unified` | The diff layout a review opens with (`S` switches it). |
| `cursorLevel` | `quiet` | How often the agent cursor steps in: `off`, `quiet`, `normal` or `active`. |
| `cursorColor` | `purple` | The colour of the agent cursor. |
| `agentRunner` | `auto` | Which CLI runs explain and check: the agent that wrote the review, `claude` or `codex`. |
| `directorModel` / `directorEffort` | `recommended` / `low` | The model and effort the cursor's director uses (always claude). |
| `explainModel` / `explainEffort` | `recommended` / `low` | The model and effort for explain on the spot. |
| `investigateModel` / `investigateEffort` | `recommended` / `medium` | The model and effort for checks, which run read-only in the review's workspace. |
| `directorCliPath` / `codexCliPath` | empty | The paths to `claude` and `codex`. Empty means search the locations listed under Requirements. |
| `fixAgent` | `claude` | The agent to start for a fix when no earlier session can take it. |
| `autoOpenPr` | on | Opens a PR's review in a workspace Orca creates for that PR's branch. |
| `directorTrace` | off | Writes each director call to `<workspace>/.orca/traces/`, for tuning. |

## How the MCP server is found

Orca starts a plugin's MCP server with the manifest's `command` and `args`, unchanged, in the agent's working directory. It does not fill in the plugin's folder. So each time Verdict's worker starts, it writes the absolute path of its `mcp/server.mjs` to `~/.verdict/mcp-server`. The manifest's `node -e` launcher reads that file. If the file is missing, the launcher exits with a message that tells you to enable the plugin once. If you install Verdict in more than one place, the copy that started last is the one used.

## Develop

There is no build step for the worker or the editor. Two bundles are committed: the MCP server (`scripts/build-mcp.sh` writes `mcp/server.mjs` and `mcp/tools.mjs`) and Monaco (`scripts/vendor-monaco.sh` writes `vendor/monaco/`).

```sh
orca plugin types .            # writes .orca/types/, which tsconfig.json extends
npx -p typescript tsc -p .
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
sh scripts/build-mcp.sh        # after changing mcp/*.ts or anything it imports
node scripts/smoke.mjs         # runs the bundled MCP server over stdio against a temporary git repo
orca plugin dev load . --json  # loads the plugin as local.verdict; approve it as it prompts
```

## License

[MIT](LICENSE). Monaco Editor in `vendor/monaco` is under its own MIT license (`vendor/monaco/LICENSE`).
