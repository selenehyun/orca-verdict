<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/hero-light.png">
  <img src="assets/readme/hero-dark.png" alt="Verdict: Review the review. Own the decision. A blocking finding is open under its line of code, with Accept, Dismiss and Comment buttons">
</picture>

# Verdict

**The whole review, on one screen.**

Review GitHub pull requests in [Orca](https://www.onorca.dev) with everything you need on one screen: the diff, who changed a line and why, types and usages, before and after images, and the conversation. An agent can help along the way.

## Get started

### 1. Install Verdict

```sh
orca plugin install selenehyun/orca-verdict
```

Review the requested access in Orca’s output, then run the printed approval command.

### 2. Open a pull request

Open **Verdict** in Orca's right sidebar and pick a pull request, or press **⌘⌥G** (**Ctrl+Alt+G** on Windows and Linux) and paste its URL. Sign in to the GitHub CLI (`gh`) with an account that can access it.

### 3. Comment and submit

Drag to select code, then click the comment icon beside the selection. Mark a file **Viewed** to fold it away. **Submit review** sends your pending comments on their own, or with an approval or a request for changes. Verdict only posts or merges when you tell it to.

Do you want to judge what an agent found in your own branch instead? See [Judge an agent's review](#judge-an-agents-review).

On first use, Verdict opens a tab where you can open a GitHub pull request or ask an agent to review your changes. Reopen it with **Verdict: get started**.

## Requirements

<!-- generated:requirements (scripts/docs.mjs; do not edit) -->

- Orca `>=1.4.276`.

<!-- /generated:requirements -->

- Node.js on `PATH` for the Verdict MCP server; types, definitions and usages of names, and folding changes that are only formatting, need Node.js 22 or later.
- The shared type server beta appears in the review’s cursor settings on supported Macs and Linux computers. Turn it on to use an existing installation or confirm a download, then choose whether to look up symbols when installed packages differ from the pull request.
- Optional [agent CLIs](docs/reference.md#agent-clis) for live explanations and checks, and to change the sidebar's filters in words.

## Review a pull request

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/pr-light.png">
  <img src="assets/readme/pr-dark.png" alt="A sample pull request in Verdict: changed files beside a split diff, with a pending reply in a thread">
</picture>

Open **Verdict** in Orca’s right sidebar to browse open PRs by project and open a review in the centre. The project of your current workspace comes first, then those whose PRs you opened recently. Each project appears as soon as GitHub answers. The filter buttons under the search box choose what you see: **Review requested**, **Mine** and **Hide work in progress**, which leaves out PRs labelled `WIP` or `DMG`. Enter a PR number or GitHub URL to find it even when it is closed. Search the projects the sidebar shows now by title, author or project name. Open results come first and closed results follow, regardless of the filters that are on. With no filter that chooses which PRs to show, the list starts with open PRs. The filter button at the end lists all filters, a star there puts one among the buttons, and a pencil changes its name and description or deletes it. In the box under them you write in your own words what to add, change or remove, such as “PRs merged in the last two weeks”: your agent CLI turns it into filters, and **Undo** takes it back. The **X** at the right of a project's row hides its repository from lists and text search; bring it back from **Hidden repositories** below the list. The last lists, including titles and authors of private PRs, are stored unencrypted on this computer so they show at once after a restart; after you switch GitHub accounts or sign out, the sidebar's next account check deletes them. To open a PR by URL, press **⌘⌥G** (**Ctrl+Alt+G** on Windows and Linux), paste a PR URL, and click **View without checkout** to see files and threads.

For a stacked pull request, choose its position in the review header to open another pull request in the stack. The **Conversation** tab lists what would merge together. [Stacked pull requests](docs/reference.md#stacked-pull-requests).

The **Conversation** tab lists the PR's comments, review summaries and threads, each in its own box. A thread ends with its reply box, **Ask** and **Resolve**, here and on the diff. Press a thread's file and line to see it in the code while the list keeps your place. Press **Open wide** on an entry to read it at full width over the diff; in a thread you can also ask and reply there. `Esc` goes back to the code where you left it.

Choose **Preview** in a Markdown file's header to read its formatted changes. The preview can mark individual words. Jump to a finding or line comment to return to **Code**.

An HTML file, such as a wireframe, runs as a page in the same place. Press its buttons, compare before and after side by side, or choose **Open wide**. Eligible npm libraries can load automatically. Load one file, one kind, one site or everything waiting for your choice. You can always allow a site for this repository. When a preview learns you used **Stop allowing** under **Loaded** to take back a permission its page used, it removes the page at once and shows a loading message until the rebuilt page is ready. See the [HTML preview rules](docs/reference.md#html-preview).

In a GitHub PR, mark changed files **Viewed** to fold them away. Files stay folded or open the way you left them until their code changes. Use **Submit review** to send pending comments and choose a comment, approval or request for changes. If you wrote comments but never sent them, the dialog says how many are left out and **View comment** goes to the first one. Once the PR is approved, merge it from the header with a method the repository allows; it then leaves the sidebar’s open PR lists at once.

You can open a PR in a worktree to work on it locally. Verdict can also open a branch's PR when Orca creates its workspace. See [threads, refresh and other PR actions](docs/reference.md#github-pull-requests).

When you return to a recently opened review, Verdict can show the last PR and agent details while it reconnects to the review file. It restores unsent reply drafts once it confirms the file. When you come back to an open one, it reads the PR again by itself if the last read failed or is over a minute old.

The review-order bar shows where to start and what you’ve seen. Open the change map to see the current file’s connections. Point to a box or focus it with the keyboard to see its connections, and select it to jump to the code. In narrow windows, the map lists the connections as text. The map keeps its open state and scroll position when you switch tabs. The grouped **Files** tab follows the same order.

A project can decide that order in a `REVIEW.md` at the top of its repository, [in its own words](docs/reference.md#reviewmd): what to look at first and what is safe to skim.

The gear at the right end of the review header opens **View settings**: Unified or Split, the cursor's guidance level and color, the guide, and **Editor settings…**, which has formatting changes, Focus view, who last changed a line, and Explanations. **Change shortcuts…** there lets you [change the review's keys](docs/reference.md#changing-keys): press an action's key, then the new one.

## Understand the change

**See who else uses what changed.** When an exported function, type, class or constant has another name, other parameters or another type, or is gone, faint text at the end of its line says so and how many places outside the pull request use it, such as **Parameter added · used in 4 places outside this PR**. Press it, or `Tab` to it from the code, for those places: first the files that aren't in the pull request, then the changed ones. It needs a local clone. See [what counts](docs/reference.md#where-a-changed-export-is-used).

A `package.json` says the same of a package whose version changed, or that was removed while code still imports it: **Version changed · imported in 9 places outside this PR**. See [which imports count](docs/reference.md#where-a-changed-package-is-imported).

**See what only moved.** Code cut in one place and pasted in another is blue instead of red and green, with a bar at its left, and only the lines changed on the way keep their colors. A title above it, at both ends, says what moved, where to or where from, which lines it is here, and how many were removed, added or edited on the way: press that to go through them. A line dropped on the way shows in red at the new place too. **View new place** and **View old place** take you to the other end. Verdict marks only [moves it is sure of](docs/reference.md#moved-code).

**Skip what a formatter did.** Changed lines that differ only in white space, line breaks, quotes and the like fold into one row in the diff's colors that says what changed, such as **−1 +4 Only line breaks, commas, semicolons changed**. Press it to see them. White space counts as formatting in every language, so a new indentation in Python or YAML folds too, and its row says **Only indentation changed**. Everything else folds only [when Verdict can prove](docs/reference.md#formatting-changes) that the code does the same, which it can in TypeScript and JavaScript. It never folds a line with a finding, comment, note, explanation or changed behavior. **Editor settings…** in View settings shows the first line of the code in place of the line counts, picks which kinds of formatting count, hides such lines like GitHub's **Hide whitespace**, or shows them as is. When they are hidden, a file's title says how many, and a press shows them. In a Markdown **Preview** nothing is hidden, and the title counts the whole change.

**Open the lines a diff skips.** An `@@` row between two hunks is a faint blue band that stands for the lines the diff leaves out. Drag its upper or lower edge to show them one by one, and drag back to hide them; a click on an edge shows 20. The button in its line-number column shows all of them, and folds them again. You can ask your agent about them, but [GitHub takes no comments there](docs/reference.md#skipped-lines).

**Compare images before and after.** An image the change adds, replaces or deletes (PNG, JPEG, GIF, WebP) shows under its file header. When the change also updates snapshot images of a component (Playwright, Vitest, Jest or Storybook), the component’s file header has an **Images** button that opens them above the code. Look at both side by side, swipe between them, or outline what changed; **Open wide** gives them the full width. When a changed component has a Storybook story, **Make before/after images** builds the project's Storybook on both commits and takes the images. The first time, an agent reads the repository and proposes the build command, or you type it; Verdict keeps it on this computer and runs nothing before you press the button. That runs the pull request's code on your computer in a sandbox (macOS, or Linux with bubblewrap), so it asks first; a setting makes it automatic for pull requests opened from GitHub, except those from a fork, with a build command you have run before. [What that code can reach and leave behind](docs/reference.md#images-made-with-storybook). [How an image is matched to a file](docs/reference.md#before-and-after-images).

**See what a name is.** Rest the pointer on a name in TypeScript or JavaScript code, and a box shows its type, signature and doc comment, as in VSCode. When a lookup takes a while, the box beside the name says it is looking up the type. If the reviewed commit is missing, Verdict tries to get it from GitHub when you look up a type or definition. For the name at the caret press `⌘K ⌘I` (`Ctrl+K Ctrl+I`); `Esc` closes the box. A name on a deleted line is read in the code before the change. When a missing file, package or compiler setting could change the answer, no type shows; when the cause is certain, such as a package that isn't installed, [the box says it](docs/reference.md#type-on-hover).

**Go to a definition or its usages.** Hold `⌘` (`Ctrl` on Windows and Linux) and click a name in the diff, or click the name and press `F12`. Verdict goes straight to the definition: to its line in the diff, or in the whole file at the reviewed commit when the PR doesn't change it. On the definition itself, and on any name with `⇧F12`, it opens the confirmed usages under the line as VSCode does, this PR's first. In the whole file, `Esc` returns you to the line where you started, and `O` opens the file in Orca's editor. The path of an imported file leads to that file, including stylesheets and SVGs imported through aliases in the config that owns the importing file. If TypeScript finds the asset's declaration, the definition leads there. A class of a CSS module (`styles.card`) leads to its rules when the import has no query or fragment. It works for TypeScript and JavaScript; other languages aren't supported yet. See [what it can and can't find](docs/reference.md#definitions-and-usages).

**See how a line came to be.** Click a line, and faint text at its end says who last changed it, when and why; point at it for what they did. For the whole history, select code in the diff and press the clock icon, or press `T` on the clicked line. The commits that changed those lines open under them as one timeline, newest first. Each shows what it did to these lines, its pull request, and behind a button what reviewers said about them there. Double-click a commit, or press `Enter` on it, for the whole file before and after it, in a tab of its own, and go on from there to the older and newer ones: those that changed the line, or all that changed the file. For changed lines, this is the history of the code they replace. See [where the history ends](docs/reference.md#line-history).

## Let an agent help

**Ask about a whole file.** Press the question icon in a file's header. The agent reads the file, and its answer opens right under the header. In a GitHub PR, the icon beside it comments on the whole file.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/explain-light.png">
  <img src="assets/readme/explain-dark.png" alt="Two selected lines of code with a short explanation open beside them">
</picture>

Where a comment box has the GitHub mark, a question box has the icon of the agent that gets the question. Ask an agent about a GitHub thread, and its answer can suggest a reply in grey in the reply box, written from your side as the author or a reviewer. Press `Tab` to use it and edit it. Nothing is posted until you press reply. **Ask a follow-up** at the end of an answer opens a question box there.

You can also ask for an edit in a PR question card: when the agent proposes one, approve it there. A new agent does the work in the PR's workspace while your review stays where it is, and its result appears in the card.

The **agent cursor** can suggest where to start and summarize the diff. Select code to get a saved explanation. See [cursor controls](docs/reference.md#the-agent-cursor). **Cursor features…** in View settings shows each thing it does with a short animation and [a switch to turn it off](docs/reference.md#six-switches); all are on by default. It also shows how often each came up in the last 30 days and what you did with it: only these [counts and times](docs/reference.md#usage-record) are kept, on this computer, until you turn that off.

To check how a PR changes behavior, open the **Findings** tab. Read up to three agent suggestions beside the code, move through them with `J` and `K`, or open one and press **Ask** to ask about it. Answers appear under the same line, across both columns in split view. **Changed behavior** is on by default, uses your Claude login and tokens for each PR, and can miss important changes. Turn it off in Settings → Plugins → Verdict.

With **Agent for the plugin's own calls** set to **Auto**, a signed-in Codex CLI can explain a selection or finding and run a check when Claude reaches its usage limit. The answer shows which agent took over and when the limit resets, if known. A specific agent choice turns off automatic switching. Selections start with Claude in every mode.

## Judge an agent's review

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/how-it-works-light.png">
  <img src="assets/readme/how-it-works-dark.png" alt="You decide on what the agent found, then confirm its fix or ask for another">
</picture>

After installing Verdict, open a **new agent terminal** in your local Git workspace. Paste the prompt below, then click **Review** in the status bar when the agent says the review is ready.

```text
Review this branch with the verdict MCP tools and tell me when the review is ready.
```

Select a finding in the agent’s review.

The finding opens below the affected lines. Press `E` for **Step-by-step** to follow the finding through the code. You can also open an existing `.orcareview` file, including [the sample](examples/sample-en.orcareview) if you have this repository checked out.

| Key | Action |
| --- | --- |
| `A` | Accept the finding |
| `D` | Dismiss the finding, then choose a reason |
| `C` | Leave a comment on the finding. In code you reached with `Tab` or the arrow keys: on that line or the selected lines |
| `?` | Ask about the finding |
| `⌘↵` (`Ctrl+Enter` on Windows and Linux) | Open the finish summary |

A grey outline shows the box you are on. From a thread, a note or a comment opened wide, the first `A`, `D` or number that picks an option only goes back to the finding; press it again to decide.

Choose **Hand to agent** in the summary. The agent fixes accepted findings and reports back in the same review.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: light)" srcset="assets/readme/ask-still-light.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/readme/ask-still-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/ask-light.webp">
  <img src="assets/readme/ask-dark.webp" alt="A question typed on a finding, and the agent's reply opening right below it in the same card">
</picture>

See [review keys and drafts](docs/reference.md#using-it) and [how the agent receives your decisions](docs/reference.md#에이전트에게-고치게-하기).

## Draft a REVIEW.md

`REVIEW.md` in a repository's root tells reviewers what to read first, what to skim and which questions to keep in mind. The [init-review-md skill](skills/init-review-md/SKILL.md) has your agent draft one from the code, the history, past reviews and what you keep pointing out in your own, and shows you the evidence for each point.

- **From a review:** when the repository has no `REVIEW.md`, the **Files** list starts with a box that offers **Draft REVIEW.md**, and **Review skills** ends with the same button. `×` puts the box away for that repository. The button starts your chosen agent in a new worktree of the repository, and your review stays open. When the draft is done, your review says so and **View proposal** takes you to it: a Verdict review with the evidence for each entry, to accept or dismiss. The agent commits or opens a PR only when you ask.
- **With Verdict:** ask an agent in an Orca terminal to “draft a REVIEW.md with Verdict”. There is nothing to install.
- **Without Verdict:** install the skill for your agent, then ask it to draft a REVIEW.md.

  ```sh
  npx skills add selenehyun/orca-verdict --skill init-review-md
  ```

If the repository already has a `REVIEW.md`, the agent proposes changes and leaves the file alone until you agree. **Review skills** then ends with **Suggested sentences for REVIEW.md**: your agent looks for the same remark in at least three PRs, in your reviews of other people’s PRs on GitHub or in Verdict in this repository’s worktrees, and writes each as a sentence in a new worktree. You accept or dismiss each one beside its evidence, and only what you accept stays in the file. The menu shows each step, the time so far, and how the search ended. Its header button shows when the search is running and when there’s a new suggestion.

- **It searches by itself, and that uses your agent’s tokens:** by default after you reviewed 10 more PRs of other people in that repository, once you submit or finish a review, and at most once a day. You hear of it over the review when there is a suggestion, and once when the first automatic search starts.
- **To be asked first,** choose **Notify only** in that row. The line then offers **Find repeated remarks**, and nothing runs until you press it.

Drafting a new `REVIEW.md` never starts by itself. [How it works](docs/reference.md#reviewmd).

## Commands

<!-- generated:commands (scripts/docs.mjs; do not edit) -->

| Command | Shortcut |
| --- | --- |
| **Verdict: get started** |  |
| **Verdict: open latest review** |  |
| **Verdict: open pull request…** | `⌘⌥G` (`Ctrl+Alt+G` on Windows and Linux) |
| **Verdict: finish review…** |  |

<!-- /generated:commands -->

The keys for reviewing are in the [key table](docs/reference.md#using-it). Change them in Settings → Plugins → Verdict ([how](docs/reference.md#changing-keys)).

## MCP tools

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/mcp-light.png">
  <img src="assets/readme/mcp-dark.png" alt="An accepted finding gets a fix from the agent, and a dismissed finding is left alone">
</picture>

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
| Before/after images | `press` | `press`, `automatic` |
| Agent cursor: guidance level | `active` | `off`, `quiet`, `normal`, `active` |
| Agent cursor: selection explanations | on | on, off |
| Agent cursor: usages and definition | on | on, off |
| Shared type server (beta) | off | on, off |
| Symbol lookup with mismatched packages (beta) | off | on, off |
| Agent cursor: answer bubbles | on | on, off |
| Agent cursor: evidence location | on | on, off |
| Agent cursor: change summaries | on | on, off |
| Agent cursor: next location | on | on, off |
| Changed behavior | on | on, off |
| Agent cursor: usage record | on | on, off |
| Agent cursor: color | `purple` | `purple`, `blue`, `teal`, `green`, `amber`, `orange`, `pink`, `accent` |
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
| Key: Next finding | `J` | text |
| Key: Previous finding | `K` | text |
| Key: Next file | `Shift+J` | text |
| Key: Previous file | `Shift+K` | text |
| Key: Accept | `A` | text |
| Key: Dismiss | `D` | text |
| Key: Comment | `C` | text |
| Key: Undo | `U` | text |
| Key: Next new | `N` | text |
| Key: Fix again | `R` | text |
| Key: Select | `X` | text |
| Key: Unified / split | `S` | text |
| Key: Unified / split, this file | `Shift+S` | text |
| Key: Fold or open the list | `B` | text |
| Key: Focus view | `F` | text |
| Key: Open file | `O` | text |
| Key: Step-by-step | `E` | text |
| Key: Ask | `?` | text |
| Key: Line history | `T` | text |
| Key: Explanations | `M` | text |
| Key: Show the guide again | `H` | text |
| Key: Cursor guide | `L` | text |
| Key: Viewed | `V` | text |

<!-- /generated:settings -->

## If you get stuck

- **The agent can't find the Verdict tools.** Make sure Verdict is enabled and start a new agent terminal in that workspace. See [MCP setup](docs/reference.md#how-the-mcp-server-is-found) if the tools are still missing.
- **No review to open.** Switch to the workspace where you asked the agent for a review and wait for it to finish writing one.
- **GitHub sign-in fails.** Run `gh auth login` and reopen the PR.
- **Remote workspace.** Open a workspace on this computer. SSH workspaces are unsupported.

## Developing Verdict

See the [development commands](docs/reference.md#develop) and [worktree rules](AGENTS.md).

## License

[MIT](LICENSE). [Monaco Editor](vendor/monaco/LICENSE), [Mermaid](vendor/mermaid/LICENSE), [Marked](vendor/marked/LICENSE), [React](vendor/react/LICENSE), and [Orca’s bundled agent icons](vendor/orca-agent-icons/LICENSE) carry their own MIT notices. [Orca’s components](vendor/orca-ui/LICENSE) are MIT too; the notices of the packages bundled with them are in the same file. [TypeScript](vendor/typescript/LICENSE) is under the Apache License 2.0.
