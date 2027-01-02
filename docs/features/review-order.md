# Review order

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/skim.gif" alt="The Files tab opens Safe to skim to show a mock, a Storybook story and a lockfile." width="720">

The review-order bar shows where to start and what you’ve seen. Open the change map to see the current file’s connections. Point to a box or focus it with the keyboard to see its connections, and select it to jump to the code. In narrow windows, the map lists the connections as text. The map keeps its open state and scroll position when you switch tabs. The **Files** tab shows the same reading groups.

Choose **View as tree** at the right of the **Files** tabs to see the folders inside each reading group. Folders start open and show how many files you’ve seen. Click a folder or press Enter on its row to fold it. **View as list** returns to the default list. Verdict remembers the view across reviews and each review’s folder folds.

If you’re new to Verdict, a card can appear beside **Expand map** on a later day after the first guide. Open the map, click the card’s close button or press Esc to dismiss it. Set the cursor guide to **Off** to skip automatic cards.

A project can use a [`REVIEW.md` at the top of its repository](../reference.md#reviewmd) to say what to look at first and what is safe to skim.

Generated files, lockfiles, mocks and stories can go under **Safe to skim**. Files with findings or a **Changed behavior** entry stay out of that group. Mark a changed file **Viewed** in a GitHub PR to fold it away. Files keep the folded or open state you chose until their code changes.

Above the diff, **Expand all files** opens every file section. Once all are open, **Collapse all files** closes them. Both actions keep the GitHub Viewed marks. Each folded file’s title says why it is folded.

See [review order and the change map](../reference.md#review-order).

## Focus view

Press `F` or turn on **Focus view** in **View settings → Editor settings…** to fold unchanged lines and dim the code around the finding or change you’re reading.

## When you return

Verdict saves your reading place when you switch tabs. Return within an hour to pick up where you left off. Orca 1.4.324 or later keeps a separate place for each split pane.
