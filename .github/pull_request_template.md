## What

<!-- The change as the user sees it, before and after, and the mechanism you changed. Keep scope tight. -->

## Why

<!-- The problem it solves, and why this approach over the alternatives. -->

## Visual proof

<!-- REQUIRED for UI changes: before and after shot paths from scripts/shots/ (e.g. .shots/before-files-dark.png → .shots/after-files-dark.png). Do not commit shots. -->
<!-- No visual change: write `N/A` and why. -->

## Testing

<!-- How you proved it works: list what ran on this head (tsc, check-ci.sh, unit tests of the changed files), the related scenes by name, any required full, same-screen or jail check, and any seeded shots. Link the required GitHub runs after Ship on this head. -->

## Risk

<!-- What could break, for whom, and how to back it out. Say if the manifest changed (the approval fingerprint changes). -->

**Level:** <!-- Low, Medium, or High -->

## Checklist

- [ ] Small and focused; no conflict with `main`
- [ ] Checks pass on this head and are listed under Testing: tsc, `scripts/check-ci.sh`, unit tests of the changed files, and the related scenes or full check on GitHub (docs only: not needed)
- [ ] Before/after shots for UI changes, or `N/A` with reason
- [ ] README checked against this change (`node scripts/docs.mjs`, then the `readme-check` skill)
- [ ] Shots use seeded data only
- [ ] Self-reviewed for correctness (code-review) and, for a change to a screen or feature, against the UX criteria in `AGENTS.md` (any conflict named under Risk)
- [ ] Passed ponytail-review on the final diff (no Must fix or Should fix left)
