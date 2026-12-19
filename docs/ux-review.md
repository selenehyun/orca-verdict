# UX review

Use this when reviewing your shots for a UI PR. Condensed from Orca's [ux-review-rubric](https://github.com/stablyai/orca/blob/main/docs/styleguide/ux-review-rubric.md) and [ux-rules](https://github.com/stablyai/orca/blob/main/docs/styleguide/ux-rules.md). Name the highest-impact friction first, then concrete changes.

## Output

1. **Top fixes:** the 3 changes that would most improve the screen. These go in your report.
2. **Friction notes:** clutter, alignment, copy, focus or flow issues, naming the element.
3. **Keyboard and speed:** can the main workflow finish in 1-2 actions, with good default focus and Enter/Esc?

## What to judge

- **Disclosure and hierarchy:** frequent actions visible and reachable; rare ones in menus. One obvious primary action; Cancel/Dismiss stay quiet (not destructive styling).
- **Click count:** drop intermediate steps when the app already knows enough to proceed.
- **Default focus:** land on the field or action the user most likely wants; Enter triggers it, Esc backs out.
- **Shortcut labels:** only for shortcuts that exist there, matching the platform binding.
- **Alignment:** rows and columns on a visible grid; text left, numbers and trailing metadata right.
- **Copy:** typo-free, short, specific. No "please", "simply", "just", "you can".
- **Empty and error states:** offer the action that fixes them; persist errors the user must read or retry, toast transient ones.
- **Affordance:** discoverable without tutorials: familiar icons, hover/focus states, tooltips on icon-only controls.
- **Density:** breathing room around the main workflow; distinct toolbar groups; no cards inside cards.
- **Animation:** only to keep continuity on expand/collapse; respect reduced motion.
- **Siblings:** a component next to a sibling in the same flow should read as one design (icons, shortcuts, submit semantics).

## In-flight feedback

Match feedback to how long the action takes:

| Duration           | Feedback                                      |
| ------------------ | --------------------------------------------- |
| 0–100 ms           | None. Anything visible reads as a glitch.     |
| 100 ms–1 s         | Disabled state only.                          |
| 1 s–3 s            | Disabled + spinner or label swap.             |
| 3 s+ or multi-step | Stage labels, progress, optional reassurance. |

- Reserve the space a control will grow into (fixed `width`, not `min-width`), so it never resizes mid-action.
- Disable at once (no double submit); show the visible loading state after ~200 ms, so fast local runs show nothing.
