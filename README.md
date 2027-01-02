<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/hero-light.png">
  <img src="assets/readme/hero-dark.png" alt="Verdict: Read. Ask. Comment. Submit. Beside each word: two changed lines of code, your question about them, your pending comment, and the Submit review button">
</picture>

# Verdict

**The whole review, on one screen.**

https://github.com/user-attachments/assets/7b8f3545-8e83-4719-b825-f89bf7bbab59

Review GitHub pull requests in [Orca](https://www.onorca.dev). Read the diff, follow moved code, and leave your review in the same tab.

## Install

```sh
orca plugin install selenehyun/orca-verdict
```

Approve the install. Install the [GitHub CLI](https://cli.github.com) (`gh`), run `gh auth login`, and pick a pull request from **Verdict** in Orca’s right sidebar.

On your first review, a short guide points out the list, code selection, and where to submit. Press **H** to see it again. Short tips can appear on later days when you encounter features such as moved code or skipped lines. Reopen a tip from **Guides** in [View settings](docs/features/settings.md).

## Find and start a review

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/pull-requests.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/sort-prs.gif" alt="The list changes to Least recently updated, then “Put the newest PRs first” is typed under the filters and saved as the order Newest first." width="100%"></a><br>
      <a href="docs/features/pull-requests.md">Filter and sort pull requests</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/review-order.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/skim.gif" alt="The Files tab opens Safe to skim to show a mock, a Storybook story and a lockfile." width="100%"></a><br>
      <a href="docs/features/review-order.md">Find where to start</a> · <a href="docs/features/review-order.md#focus-view">Use Focus view</a>
    </td>
  </tr>
</table>

[Stacked pull requests](docs/features/pull-requests.md#stacked-pull-requests)

## Read the change

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/moved-code.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/moved-hide.gif" alt="Moved code is set to Hide in Editor settings: both places get shorter, the edited line stays, and the count in the file’s title shows the lines again." width="100%"></a><br>
      <a href="docs/features/moved-code.md">Fold or hide moved code</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/formatting.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.20.1/formatting.gif" alt="Two folded rows summarize formatting changes. Opening one reveals an invoice call split across several lines." width="100%"></a><br>
      <a href="docs/features/formatting.md">Fold formatting changes</a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/skipped-lines.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/skipped-lines.gif" alt="Dragging a gap’s edge shows three of the lines a diff skips, a button shows all seven, and the same button folds them again." width="100%"></a><br>
      <a href="docs/features/skipped-lines.md">Open skipped lines</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/markdown-preview.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/all-files.gif" alt="Expand all files opens two folded guides, then pressing Preview with Shift held shows both as formatted pages." width="100%"></a><br>
      <a href="docs/features/markdown-preview.md">Read rendered Markdown</a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/html-preview.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/preview-html.gif" alt="The original and modified checkout previews appear side by side. Apply discount lowers the modified preview’s total from $48.00 to $43.20." width="100%"></a><br>
      <a href="docs/features/html-preview.md">Try an HTML preview</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/images.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/image-changes.gif" alt="Pressing Images opens the original and modified images of a product card. Highlight marks the new divider in green on the modified image, and turning it off shows the divider in gray." width="100%"></a><br>
      <a href="docs/features/images.md">Compare original and modified images</a> · <a href="docs/features/images.md#make-images-with-storybook">Make images with Storybook</a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/images.md#go-through-the-images-that-changed"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/changed-images.gif" alt="The next arrow opens Refund, the second changed image in OrderSummary. Open wide keeps Refund in view, then the next arrow opens Sale in ProductCard." width="100%"></a><br>
      <a href="docs/features/images.md#go-through-the-images-that-changed">Go through the images that changed</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/agent-questions.md#read-changed-behavior"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/changed-behavior.gif" alt="Pressing Changed behavior at the end of a line opens a Before and an After line under it, with a bar beside the code they are about." width="100%"></a><br>
      <a href="docs/features/agent-questions.md#read-changed-behavior">Read changed behavior</a>
    </td>
  </tr>
</table>

## Understand the code

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/types.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.20.0/type-hover.gif" alt="Resting on localStorage, JSON.stringify and labels shows their types. Under the last one, a note says that the real type may be different because a package isn’t installed." width="100%"></a><br>
      <a href="docs/features/types.md">Read a type on hover</a> · <a href="docs/features/types.md#npm-type-downloads-beta">Download missing types (beta)</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/definitions.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.20.1/definitions.gif" alt="A name in the diff leads to its definition in the whole file. Back to the line you were on returns to the diff, where its confirmed usages in three files open under the line." width="100%"></a><br>
      <a href="docs/features/definitions.md">Follow definitions and usages</a> · <a href="docs/features/definitions.md#usages-outside-a-pull-request">Find usages outside the PR</a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/line-history.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.20.1/line-history.gif" alt="A changed line is selected and its clock button pressed. The three commits that changed the line open under it, newest first, with a button for a review comment." width="100%"></a><br>
      <a href="docs/features/line-history.md">Trace line history</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/conversation.md#images-and-diagrams"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.12.0/diagrams.gif" alt="A comment flowchart about returns switches to its Mermaid source and back." width="100%"></a><br>
      <a href="docs/features/conversation.md#images-and-diagrams">Read diagrams in comments</a>
    </td>
  </tr>
</table>

## Talk and submit

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/conversation.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.20.0/open-wide.gif" alt="In the Conversation tab, Open wide expands a refund thread over the code and shows its replies and reply box. Back to the code returns the thread to its entry. Both transitions are slowed down in this GIF." width="100%"></a><br>
      <a href="docs/features/conversation.md">Read a thread in full</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/submit-review.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/unsent-comments.gif" alt="Submit review says one unsent comment is left out. View comment returns to the unsent draft." width="100%"></a><br>
      <a href="docs/features/submit-review.md">Submit a review</a>
    </td>
  </tr>
</table>

## Ask an agent for help

A finding card still marks a partial answer when you reopen the review.

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <a href="docs/features/agent-questions.md"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/ask-selection.gif" alt="Two lines of a cart total are selected, a question is typed in the box below them, and Claude’s answer appears there." width="100%"></a><br>
      <a href="docs/features/agent-questions.md">Ask about selected code</a>
    </td>
    <td width="50%" valign="top">
      <a href="docs/features/agent-questions.md#ask-about-a-whole-file"><img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/ask-file.gif" alt="The question button in a file’s header opens a box, and Claude’s answer about the whole file appears above the code." width="100%"></a><br>
      <a href="docs/features/agent-questions.md#ask-about-a-whole-file">Ask about a whole file</a>
    </td>
  </tr>
</table>

## Requirements

<!-- generated:requirements (scripts/docs.mjs; do not edit) -->

- Orca `>=1.4.276`.

<!-- /generated:requirements -->

- Node.js on `PATH` for the Verdict MCP server. Node.js 22 or later for the built-in search for types, definitions and usages, and for folding edits such as changed quotes in TypeScript or JavaScript.
- The shared type server beta appears in the review’s cursor settings on supported Macs and Linux computers. Turn it on to share one server across reviews. Verdict can download the exact version it names for you, without automatic updates, or you can install it yourself with `npm install -g shared-tsserver`.
- Optional [agent CLIs](docs/reference.md#agent-clis) for live explanations and checks, and to change the sidebar's filters and orders in words.

[Settings](docs/features/settings.md) · [Commands](docs/features/commands.md) · [MCP tools](docs/features/mcp-tools.md) · [Judge an agent’s review](docs/features/judge-agent-review.md) · [Run review skills](docs/features/judge-agent-review.md#run-review-skills) · [Propose a REVIEW.md](docs/features/review-md.md) · [Help](docs/features/help.md) · [Development](docs/reference.md#develop) · [License](docs/features/license.md)
