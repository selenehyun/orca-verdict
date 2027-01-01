# If you get stuck

- **The agent can't find the Verdict tools.** Make sure Verdict is enabled and start a new agent terminal in that workspace. See [MCP setup](../reference.md#how-the-mcp-server-is-found) if the tools are still missing.
- **No review to open.** Switch to the workspace where you asked the agent for a review and wait for it to finish writing one.
- **GitHub sign-in fails.** Install the GitHub CLI (`gh`) if it’s missing, run `gh auth login`, then reopen the PR.
- **Remote workspace.** Open a workspace on this computer. SSH workspaces are unsupported.
