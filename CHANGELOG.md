# Changelog

## 0.8.0

- **Changed behavior** is now on by default. After you open a GitHub pull request’s review, its Findings tab lists up to three AI-suggested changes in behavior. It uses your own Claude login, costs about $0.02 per pull request, runs again when you load new commits, and can miss important changes. To stop it, turn off **Changed behavior** in Settings → Plugins → Verdict. If you had already turned it off, it stays off.
- **Focus view** is now off by default. Turn it on with **Focus view** in the review header or by pressing `F`. If you had already turned it on or off, Verdict keeps your choice. The guide now introduces it; press `H` to replay the guide.
- Orca asks you to approve this update, and Verdict gets no new permissions.
- Reopening a pull request from the Verdict sidebar shows its last review right away while Verdict checks GitHub. If there are new commits, the review keeps its diff until you choose **Refresh**. Opening a pull request for the first time is faster too.
- The Verdict sidebar shows your last list when you reopen it or switch tabs, and keeps it on screen during a refresh. It also remembers your tab and search after a restart.
- In the sidebar’s **To review** tab, turn off **Only PRs assigned to me** to also see other people’s open pull requests that are neither drafts nor approved.
- Selecting a GitHub thread goes straight to it instead of shaking the page around it, and the page stays still when the whole thread is already in view.
- Syntax colors stay correct when a diff skips part of a file, such as the start of a long comment or string.
- GitHub comments from the last 30 days show how long ago they were written. Older ones show the date. Point to the time to see the full date and time.
- **Submit review** shows a pending count only when you have pending comments.

## 0.7.1

- Pull requests in the Verdict sidebar now show an open or draft icon and, when available, labels, the author, when the pull request was opened and last updated, review and check status, and the comment count. Each row shows up to ten labels, with a shared limit across visible rows. `+N` counts the hidden labels.

## 0.7.0

- Browse open GitHub pull requests by project in the Verdict sidebar. Open a review there without checking out the branch.
- Choose **Open GitHub pull request…** from the **+** menu in Orca’s tab bar to open a pull request by URL.
- **Viewed** checkboxes update as soon as you click them. If GitHub can’t save a change, Verdict restores the previous check and shows the error.
- GitHub thread comments, replies, and Markdown agent answers display tables, read-only task lists, nested lists, strikethrough, and collapsible details, even in long comments. Images become links only for HTTPS addresses, and Markdown over the size limit appears as its original text.
- Enable **Changed behavior** in Settings → Plugins → Verdict to see up to three suggestions in a pull request’s Findings tab, each linked to its line in the diff. This setting is off by default, uses your Claude login and tokens, and can miss important changes.
- Cursor guide labels stay on one line while descriptions wrap. The menu stays within the editor in narrow windows.
- Verdict’s Orca plugin listing has new cover art and screenshots.

## 0.6.1

- Refreshing a pull request after new commits now loads the new diff. The 0.6.0 release notes announced this, but the refresh could still fail.

## 0.6.0

- On first use, the Get Started tab helps you open a GitHub pull request or ask an agent to review your changes.
- Review files in a suggested reading order. Use the map to see how changed files relate and jump to a file.
- Choose which Orca agent and model Verdict uses. Answer cards show which agent replied.
- Pull request details and GitHub threads reappear when you return to a review tab. Open resolved threads from the thread list. Refresh after new commits to load the new diff and keep your decisions and unsent text.
- Explain reads the whole selection for typical code ranges. For very long selections, it keeps both ends and tells you when it uses an excerpt.
- The agent cursor shows line questions and replies beside the code.
- Verdict has a new icon. Use **Verdict: finish review…** in the command palette to open the finish dialog.

## 0.5.0

- Line questions show answers beside the code, render Mermaid diagrams inline, and offer a Follow button to follow the agent's walkthrough.
- Finding cards stay anchored to their code range as you scroll. Drag to resize a card and expand it to read long findings and replies.
- When reviewing your own PR, ask Verdict to suggest a natural reply in the GitHub thread and edit it before posting. Import GitHub comments as findings to track them in Verdict.
- Explain dots mark saved explanations, with names that help you tell them apart. Marks keep their place as the diff scrolls, and repeated selections reuse the saved explanation.
- Unsent drafts return when the review editor remounts, with text restored to the review and target where it was written.
- Review-loop fixes keep stored decisions tied to the right review, report MCP and submission errors, and keep question progress visible. The finish dialog makes remaining files easier to scan before sending.

## 0.4.2

- Verdict ships CSS symbols for its Monaco controls and checks each committed release for binaries disallowed by Orca's community catalog.
- The agent cursor defaults to Detailed, glides between walkthrough steps, and places explanations beside the selected code. Saved explanations can be reopened from the gutter.
- Walkthroughs show saved changes while their files load and read pinned PR files without a local checkout. Self-reviews load their own GitHub context.
- GitHub drafts, writes, notes and decisions stay with their PR, account and revision. A stale editor binding recovers within its own review tab.
- The review summary lets you jump to undecided findings and unchecked files before sending. Verdict saves unsaved decisions before delivery and shows when the save fails.
- Review skills can import findings with rule citations in prose. Verdict keeps local rule references scoped to the reviewed repository and shows feedback while the skill runs.
- The Korean UI uses clearer wording in reviews, selection explanations, and GitHub controls.
- The README describes the current review flow. A scheduled Ubuntu workflow refreshes the seeded review and PR images, and CI checks README updates for user-facing changes.
- Seeded checks exercise the full review flow, including agent answers, walkthroughs, handoff, and draft GitHub comments.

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
