# UX review

Use this when reviewing your shots for a UI PR. Condensed from Orca's [ux-review-rubric](https://github.com/stablyai/orca/blob/046d18499b434214e5cce758290d8e470704c44f/docs/styleguide/ux-review-rubric.md) (MIT, notice in the [style guide](styleguide.md)). Name the highest-impact friction first, then concrete changes.

## Output

1. **Top fixes:** the 3 changes that would most improve the screen. These go in your report.
2. **Friction notes:** clutter, alignment, copy, focus or flow issues, naming the element.
3. **Keyboard and speed:** can the main workflow finish in 1-2 actions, with good default focus and Enter/Esc?

## What to judge

- **UX criteria:** the change meets all [five](../AGENTS.md#ux-criteria), or the PR body names the conflict.
- **Disclosure and hierarchy:** frequent actions visible and reachable; rare ones in menus. One obvious primary action.
- **Click count:** drop intermediate steps when the app already knows enough to proceed.
- **Default focus:** land on the field or action the user most likely wants; Enter triggers it, Esc backs out.
- **Alignment:** rows and columns on a visible grid; text left, numbers and trailing metadata right.
- **Empty and error states:** offer the action that fixes them; persist errors the user must read or retry, toast transient ones.
- **Affordance:** discoverable without tutorials: familiar icons, hover/focus states.
- **Density:** breathing room around the main workflow; distinct toolbar groups; no cards inside cards.
- **Animation:** only to keep continuity on expand/collapse.
- **Style guide:** every changed part follows it: [parts](styleguide.md#parts), [steps](styleguide.md#steps), [feedback by duration](styleguide.md#feedback-by-duration), [siblings](styleguide.md#siblings) and [words](styleguide.md#words).
