# Ask an agent

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/ask-selection.gif" alt="Two lines of a cart total are selected, a question is typed in the box below them, and Claude’s answer appears there." width="720">

Drag to select code and use **Ask the agent** beside it. The answer opens under the lines. The same area has the button for a [GitHub comment](submit-review.md).

## Ask about a whole file

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/ask-file.gif" alt="The question button in a file’s header opens a box, and Claude’s answer about the whole file appears above the code." width="720">

Press the question icon in a file's header. The agent reads the file, and its answer opens right under the header.

## Follow up

The question card keeps waiting while its agent session works. If the session finishes without a reply, use **View in session** to check its terminal.

When the agent asks for you in its own terminal, such as for a permission, the waiting line adds **needs you**. Press **View in session** to open that terminal. The sign goes once the agent goes on. With some agents it can stay a while after you answered there.

Where a comment box has the GitHub mark, a question box has the icon of the agent that gets the question. Ask an agent about a GitHub thread, and its answer can suggest a reply in grey in the reply box, written from your side as the author or a reviewer. Press `Tab` to use it, edit it, then press reply to post it. **Ask a follow-up** at the end of an answer opens a question box there.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/answer-steps.gif" alt="An answer stays in place as two walkthrough steps arrive. Follow walkthrough opens the steps in the code." width="720">

An answer about a finding can come with steps through the code. It stays in the card while you read; press **Follow walkthrough** to go through the steps, also while more are still coming.

You can ask for an edit in a PR question card and approve it there once the agent proposes one. A new agent does the work in the PR's workspace while your review stays where it is, and its result appears in the card.

See [inline questions and answers](../reference.md#묻기-answered-on-the-spot) and [agent setup and availability](../reference.md#agent-clis).

## Read changed behavior

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/changed-behavior.gif" alt="Pressing Changed behavior at the end of a line opens a Before and an After line under it, with a bar beside the code they are about." width="720">

To check how a PR changes behavior, read up to three agent suggestions in **Findings** or move through them with `J` and `K`. Press **Changed behavior** at the end of a line or in the thin row below it to open what changed as lines of the diff; the code above stays in place. If a row would move code you are reading, it waits until you scroll away. A file's **Changed behavior** count opens its first suggestion, even when the file is folded. In a narrow file header, the count appears under the file name beside the file buttons. Press it again to close a single note or cycle through several. An open suggestion shows **− Before** under the old code and **+ After** under the new code, or one under the other in Unified. A behavior that starts or stops has one line. A bar at the left marks the code the suggestion is about, and shows faintly when you point at **Changed behavior**. Without a bar, the agent gave no lines that fit the diff. Point at the line, or go to it with the keyboard, and press **Ask** at its right end to ask about the change. The descriptions stay in the question card under the same line, across both columns in split view. **Changed behavior** is on by default, uses your Claude login and tokens for each PR, and can miss important changes. Turn it off in Settings → Plugins → Verdict.

## See potential issues in new code

Turn on **Potential issues** in **Cursor features**, and AI marks potential issues on up to three added lines of a PR: the line turns yellow, with a warning sign beside its number and the reason at its end. Press either one, or **Potential issues** in the file's title, to see the code the reason rests on. Where a dot and a long line leave no room for either, point at the code. The marks are also listed in **Findings**, but they are not findings: nothing about them is sent to GitHub.

It can miss problems, so a PR without marks still needs your review, and a mark can be wrong. It is off by default. When it is on, each check asks up to two questions with your Claude login and tokens. If needed, Verdict fetches the code of the PR, and AI may read repository files beyond the diff. It works for TypeScript, JavaScript, Svelte and Vue. See [its limits](../reference.md#potential-issues-in-new-code).

## Other help in a review

<picture>
  <source media="(prefers-color-scheme: light)" srcset="../../assets/readme/explain-light.png">
  <img src="../../assets/readme/explain-dark.png" alt="Two selected lines of code with a short explanation open beside them">
</picture>

The **agent cursor** can suggest where to start and summarize the diff. Select code to get a saved explanation. See [cursor controls](../reference.md#the-agent-cursor). **Cursor features…** in View settings shows each thing it does with a short animation and [a switch to turn it off](../reference.md#six-switches). The six cursor guidance switches are on by default. The window shows how often each kind of guidance came up in the last 30 days and what you did with it. It keeps only these [counts and times](../reference.md#usage-record) on this computer until you turn that off.

With **Agent for the plugin's own calls** set to **Auto**, a signed-in Codex CLI can explain a selection or finding and run a check when Claude reaches its usage limit. The answer shows which agent took over and when the limit resets, if known. A specific agent choice turns off automatic switching. Selections start with Claude in every mode.
