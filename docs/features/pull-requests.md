# Find and open pull requests

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/sort-prs.gif" alt="The list changes to Least recently updated, then “Put the newest PRs first” is typed under the filters and saved as the order Newest first." width="720">

## Open a review

After installing Verdict, review the requested access in Orca’s output and run the printed approval command. Install the GitHub CLI (`gh`) and run `gh auth login` with an account that can access the pull request.

The first tab offers to open a pull request or ask an agent to review your changes. **Verdict: get started** reopens it.

Open **Verdict** in Orca’s right sidebar to browse open PRs by project and open a review in the centre. The project of your current workspace comes first, then those whose PRs you opened recently. Each project appears as soon as GitHub answers.

## Find the pull requests you want

Choose **Review requested**, **Mine** or **Hide work in progress** under the search box. **Hide work in progress** leaves out PRs labeled `WIP` or `DMG`, unless you change its labels. The list starts with open PRs unless you filter for other states, such as closed or merged.

Changing a filter or the sort asks GitHub for an update. If that choice has results from the last five minutes, those show at once. Otherwise the current list stays on screen until the complete update arrives if it has PRs and is that recent. Loading rows appear when neither list can stay. Press **Refresh** to show loading rows at once. If a refresh fails, the previous list comes back with the error.

Choose the current order on the right of the filter row to expand the sort choices in place. Choose **Recently updated**, **Least recently updated**, **Oldest opened**, or a saved order to close the choices and reorder the results within each project, including the next page. With the keyboard, press Enter to open the choices and Tab to reach the one you want. Enter applies it and keeps focus on the chosen order.

Enter a PR number or GitHub URL to find it even when it is closed. Search the projects the sidebar shows now by title, author or project name. Search ignores the selected filters, with open results first and closed results after them.

The filter button at the end lists all filters. A star puts a filter among the buttons. Use the pencil to change its name or description or delete it. In the box under them you write in your own words what to add, change or remove, such as “PRs merged in the last two weeks”. Your agent CLI turns it into filters, and **Undo** takes it back. The **X** at the right of a project's row hides its repository from lists and text search. Bring it back from **Hidden repositories** below the list.

Opening the filters asks your agent CLI for short examples based on the list. With automatic agent selection, examples and requests you send switch to the other CLI at a usage limit. The empty box shows examples when available, and pauses while you type or a request is running. Examples are typed key by key, at the pace of a fast typist, and each rests for about three seconds. With reduced motion, they appear whole. If only one example fits, it stays in the box after it finishes typing. One window types at a time; an example in another window stays whole. Examples for up to eight situations stay in memory for this sidebar session and are reused when your filters, saved orders, current order and language are the same, each count is still zero or still above zero, and the list is still fully counted or still not. While the agent works, the send button becomes **Cancel**. An in-progress request can finish after you close the filters. A failed request can retry when you reopen the filters after 30 minutes. The agent sees your filters and orders as you saved them, with their names, descriptions and conditions, so also a label, login, title word or branch you put there. Of the loaded list it sees counts only, such as how many PRs are drafts, fail their checks or wait long: no titles, labels, comments, author names, PR numbers or repository names.

Use the same box to add a saved order, for example “Show the PRs waiting longest first”. Verdict uses the oldest last update for “waiting longest” and shows the criterion next to the saved name. Your agent can change filters and add an order in one request. Use **Undo** to take the changes back. In the expanded filter list, use the pencil to rename or delete a saved order, or describe the correction in the box. Select any saved order again without an agent. Saved orders use the opened or last updated date.

## When you return

The last lists, including titles and authors of private PRs, are stored unencrypted on this computer so they show at once after a restart. After you switch GitHub accounts or sign out, the sidebar's next account check deletes them.

## Open by URL or work in a checkout

To open a PR by URL, press **⌘⌥G** (**Ctrl+Alt+G** on Windows and Linux), paste a PR URL, and click **View without checkout** to see files and threads.

Use **Open as local worktree** to start a review in a checkout. Opening a PR from the sidebar or choosing **View without checkout** takes you to its existing local review, even in another workspace. A toast names the workspace when Verdict switches to it. Brief confirmations, such as a copied snippet or a refreshed review, appear above the bottom bar. When Orca creates a workspace, Verdict can open its branch’s PR in the background and reuse the same review. See [threads, refresh and other PR actions](../reference.md#github-pull-requests).

When you return to a recently opened review, Verdict can show the last PR and agent details while it reconnects to the review file. It restores unsent drafts of replies once it confirms the file. When you come back to an open one, it reads the PR again by itself if the last read failed or is over a minute old.

## Stacked pull requests

For a stacked pull request, choose its position in the review header to open another pull request in the stack. The **Conversation** tab shows the whole stack and marks which pull requests are outside the merge. The review offers **Preview stack** under the merge action when related pull requests can be linked. [Stacked pull requests](../reference.md#stacked-pull-requests).
