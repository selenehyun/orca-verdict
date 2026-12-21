# Changelog

## 0.4.1

- Lines you ask about show a waiting mark while the agent prepares an answer. Finding questions can recover when delivery fails, and long findings fit in the agent’s input. Finding cards show the reply or open its walkthrough, and offer a retry when there’s nothing to show.
- The agent cursor helps you browse every review. Its guidance, skills and model costs stay with the review that requested them, and CLI errors say what went wrong.
- Walkthrough steps stay in view as you move between them. Each move plays once, and the cursor stays on the active line as you scroll.
- Select code and the agent cursor opens an explanation beside it. Expand the card to see its history, including Git blame, related pull requests and nearby review decisions.
- Open reviews keep working when their files change. You can keep asking questions, see answers, continue the walkthrough or open the latest review. Verdict recognizes its own autosaves. Drafts, decisions and answers stay with the right review when you switch, and text whose target disappeared is available under Unsent text.
- Each review tab keeps its own file and replies. A pull request tab can no longer pick up a different review’s file, and the recovery banner names the file open in that tab.
- Verdict Dev starts its own MCP server without using the installed Verdict’s server path. Headless Chrome checks use a mock keychain so they run without macOS keychain prompts.

## 0.4.0

- Verdict Dev can run beside an installed Verdict, with a separate review extension, MCP server, decision ledger and shortcut.
- Open pull requests by shortcut or in a local worktree. PR reviews can refresh changes and work with GitHub threads and submissions. The review editor keeps places and drafts attached to the right revision when the diff moves.
- Reviews can ask agents about selected code and GitHub threads, run skills from the review, and show when answers and fixes arrive.
- Fixes across handoffs, repeated review rounds and the decision ledger keep edits and decisions with the review, workspace and branch that produced them.
- The editor loads from a dedicated frame entry, and Codex explain and check runs isolate the agent’s tool configuration.
