# Comment and submit

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/unsent-comments.gif" alt="Submit review says one unsent comment is not part of the review, and View comment goes back to its draft." width="720">

<picture>
  <source media="(prefers-color-scheme: light)" srcset="../../assets/readme/pr-light.png">
  <img src="../../assets/readme/pr-dark.png" alt="A sample pull request in Verdict: changed files beside a split diff, with a pending reply in a thread">
</picture>

Drag to select code, then click the comment icon beside the selection. Use the comment icon in the file header to comment on the whole file. The box shows when it is sending to GitHub. If sending fails, it keeps your unsent draft and shows the reason beside the buttons.

Use **Submit review** to send pending comments on their own or with an approval or a request for changes. If you wrote comments but never sent them, the dialog says how many are left out and **View comment** goes to the first one.

Once the PR is approved, merge it from the header with a method the repository allows. It leaves the sidebar’s open PR lists at once. Verdict posts and merges only when you tell it to.

See [GitHub review actions](../reference.md#github-pull-requests) and [merge requirements](../reference.md#merging-an-approved-pr).
