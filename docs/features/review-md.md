# Propose a REVIEW.md

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/review-md-box.gif" alt="Propose REVIEW.md starts an agent from the Files tab. When it finishes, the review shows a View proposal button." width="720">

`REVIEW.md` in a repository's root tells reviewers what to read first, what to skim and which questions to keep in mind. The [init-review-md skill](../../skills/init-review-md/SKILL.md) has your agent draft one from the code, the history, past reviews and what you keep pointing out in your own, and shows you the evidence for each point.

- **From a review.** When the repository has no `REVIEW.md`, the **Files** list starts with a box that offers **Propose REVIEW.md**, and **Review skills** ends with the same button. The repository must be a local project in Orca. The offer doesn’t appear if the change you review touches `REVIEW.md`. `×` puts the box away for that repository. The button starts your chosen agent in a new worktree of the repository, and your review stays open. When the proposal is ready, your review says so and **View proposal** takes you to it: a Verdict review with the evidence for each entry, to accept or dismiss. The agent commits or opens a PR only when you ask.
- **With Verdict.** Ask an agent in an Orca terminal to “draft a REVIEW.md with Verdict”. There is nothing to install.
- **Without Verdict.** Install the skill for your agent, then ask it to draft a REVIEW.md.

  ```sh
  npx skills add selenehyun/orca-verdict --skill init-review-md
  ```

If the repository already has a `REVIEW.md`, the agent proposes changes and leaves the file alone until you agree. **Review skills** then ends with **Suggested sentences for REVIEW.md**. Your agent looks for the same remark in at least three PRs, in your reviews of other people’s PRs on GitHub or in Verdict in this repository’s worktrees, and writes each as a sentence in a new worktree. You accept or dismiss each one beside its evidence, and only what you accept stays in the file. The menu shows each step, the time so far, and how the search ended. Its header button shows when the search is running and when there’s a new suggestion.

- **Automatic search** uses your agent’s tokens. By default it runs after you review 10 more PRs of other people in that repository, once you submit or finish a review, and at most once a day. You hear of it over the review when there is a suggestion, and once when the first automatic search starts.
- **To be asked first,** choose **Notify only** in that row. The line then offers **Find repeated remarks**, and nothing runs until you press it.

Drafting a new `REVIEW.md` never starts by itself. [How it works](../reference.md#reviewmd).
