<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/hero-light.png">
  <img src="assets/readme/hero-dark.png" alt="Verdict: Review the review. Own the decision. A blocking finding is open under its line of code, with Accept, Dismiss and Comment buttons">
</picture>

# Verdict

**The whole review, on one screen.**

Review GitHub pull requests in [Orca](https://www.onorca.dev). Read the diff, follow the code, and leave your review in the same tab.

## Install

```sh
orca plugin install selenehyun/orca-verdict
```

Approve the install, sign in to `gh`, and pick a pull request from **Verdict** in Orca’s right sidebar.

## Find and start a review

### Filter pull requests

See the pull requests you want to review in Orca’s sidebar.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.11.0/sidebar-filters.gif" alt="The Review requested filter changes which pull requests are listed under sample-shop." width="720">

[Pull request filters guide](docs/features/pull-requests.md)

### Find where to start

Read the important files first and skim groups like mocks and stories.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.12.1/skim.gif" alt="The Files tab expands Safe to skim to show a mock folder and a Storybook story." width="720">

[Review order guide](docs/features/review-order.md)

## Read the change

### Follow moved code

Jump between both places and step through the lines edited on the way.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.16.0/moved-changes.gif" alt="A moved shipping function is highlighted at both locations, with two edited lines shown in diff colors." width="720">

[Moved code guide](docs/features/moved-code.md)

### Fold formatting changes

Collapse formatting edits into rows you can open when needed.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.15.1/formatting.gif" alt="A folded row opens to show an invoice call reformatted across several lines." width="720">

[Formatting changes guide](docs/features/formatting.md)

### Open skipped lines

Reveal unchanged lines between two parts of a diff.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.16.0/skipped-lines.gif" alt="The gap between shelf calls opens to show the intervening lines and folds closed again." width="720">

[Skipped lines guide](docs/features/skipped-lines.md)

### Read rendered Markdown

See changed words in the formatted document.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.16.0/preview-markdown.gif" alt="The packing guide switches from code to a rendered list with a changed word marked." width="720">

[Markdown preview guide](docs/features/markdown-preview.md)

### Try an HTML preview

Compare both versions and try the new controls.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.16.0/preview-html.gif" alt="Two checkout previews appear side by side, and Apply discount lowers the total on the right." width="720">

[HTML preview guide](docs/features/html-preview.md)

### Compare before and after images

Put images side by side, swipe between them, or outline the differences.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.14.0/pictures.gif" alt="A swipe divider reveals the change in an order summary, then Changes outlines the differences." width="720">

[Before and after images guide](docs/features/images.md)

## Understand the code

### Read a type on hover

See the signature and doc comment of a name in the diff.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.14.0/types.gif" alt="Hovering over taxFor opens its function signature and documentation." width="720">

[Type on hover guide](docs/features/types.md)

### Follow definitions and usages

Jump to a TypeScript or JavaScript definition and see where the name is used.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.10.0/definitions.gif" alt="The diff jumps from taxFor to its definition and shows a list of its callers." width="720">

[Definitions and usages guide](docs/features/definitions.md)

### Trace line history

Read the commits that changed a line, with their pull requests and comments.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.15.1/history-timeline.gif" alt="Selecting a checkout line opens a timeline of the commits and review comments that changed it." width="720">

[Line history guide](docs/features/line-history.md)

## Talk and submit

### Read a thread in full

Open a conversation wide to read, reply or resolve it.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.11.0/conversation-wide.gif" alt="A thread about refunds opens from the Conversation tab with the replies and reply box visible." width="720">

[Conversation guide](docs/features/conversation.md)

### Read diagrams in comments

Read a Mermaid flowchart or sequence diagram and open its source.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.12.0/diagrams.gif" alt="A comment flowchart about returns switches to its Mermaid source and back." width="720">

[Diagrams in comments guide](docs/features/conversation.md#pictures-and-diagrams)

### Submit a review

Find unsent comments before sending your review to GitHub.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.11.0/unsent-comments.gif" alt="Submit review flags one unsent comment, and View comment returns to its draft." width="720">

[Submitting a review guide](docs/features/submit-review.md)

## Ask an agent for help

### Ask about selected code

Open a question with the lines you want the agent to read.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.11.0/ask-selection.gif" alt="Dragging over the cart subtotal reveals the question button, which opens a box for the selected code." width="720">

[Questions about code guide](docs/features/agent-questions.md)

### Ask about a whole file

Open a question from the file header and read the answer below it.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.11.0/ask-file.gif" alt="The cart file’s question button opens an input, then the answer appears below the header." width="720">

[Questions about a file guide](docs/features/agent-questions.md#ask-about-a-whole-file)

## Requirements

<!-- generated:requirements (scripts/docs.mjs; do not edit) -->

- Orca `>=1.4.276`.

<!-- /generated:requirements -->

- Node.js on `PATH` for the Verdict MCP server; types, definitions and usages of names, and folding changes that are only formatting, need Node.js 22 or later.
- Optional [agent CLIs](docs/reference.md#agent-clis) for live explanations and checks, and to change the sidebar's filters in words.

[Settings](docs/features/settings.md) · [Commands](docs/features/commands.md) · [MCP tools](docs/features/mcp-tools.md) · [Judge an agent’s review](docs/features/judge-agent-review.md) · [Draft a REVIEW.md](docs/features/review-md.md) · [Help](docs/features/help.md) · [Development](docs/reference.md#develop) · [License](docs/features/license.md)
