# Judge an agent's review

<picture>
  <source media="(prefers-color-scheme: light)" srcset="../../assets/readme/how-it-works-light.png">
  <img src="../../assets/readme/how-it-works-dark.png" alt="You decide on what the agent found, then confirm its fix or ask for another">
</picture>

After installing Verdict, open a **new agent terminal** in your local Git workspace. Paste the prompt below, then click **Review** in the status bar when the agent says the review is ready.

```text
Review this branch with the verdict MCP tools and tell me when the review is ready.
```

Select a finding in the agent’s review.

The finding opens below the affected lines. Press `E` for **Step-by-step** to follow the finding through the code. You can also open an existing `.orcareview` file, including [the sample](../../examples/sample-en.orcareview) if you have this repository checked out.

| Key | Action |
| --- | --- |
| `A` | Accept the finding |
| `D` | Dismiss the finding, then choose a reason |
| `C` | Leave a comment on the finding. In code you reached with `Tab` or the arrow keys, comment on that line or the selected lines |
| `?` | Ask about the finding |
| `⌘↵` (`Ctrl+Enter` on Windows and Linux) | Open the finish summary |

A grey outline shows the box you are on. From a thread, a note or a comment opened wide, the first `A`, `D` or number that picks an option goes back to the finding. Press it again to decide.

A toast names the finding you accepted or dismissed. Point at the stack to see earlier decisions. The toast with **Undo** is the one you can undo now.

Choose **Hand to agent** in the summary. The agent fixes accepted findings and reports back in the same review.

A question stays open while the agent works. Use **Cancel** in the card to stop waiting. If the line also says **needs you**, the agent asks for you in its terminal: press **View in session** beside it.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: light)" srcset="../../assets/readme/ask-still-light.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="../../assets/readme/ask-still-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="../../assets/readme/ask-light.webp">
  <img src="../../assets/readme/ask-dark.webp" alt="A question about a finding with the agent’s reply directly below it in the same card">
</picture>

See [review keys and drafts](../reference.md#using-it) and [how the agent receives your decisions](../reference.md#에이전트에게-고치게-하기).

## Run review skills

Open **Review skills** in the header, select the skills you want and press **Run (1)**. The number is how many you selected. They run in the review’s agent session, and Verdict opens one if there is none. Keep reading the diff while the agent works. Its findings appear in your review. The chips in the header show how each skill ended. Press one to see only its findings.
