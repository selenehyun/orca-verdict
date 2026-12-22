## What

<!-- The change as the user sees it, before and after, and the mechanism you changed. Keep scope tight. -->

## Why

<!-- The problem it solves, and why this approach over the alternatives. -->

## Visual proof

<!-- REQUIRED for UI changes: before and after shot paths from scripts/shots/ (e.g. .shots/before-files-dark.png → .shots/after-files-dark.png). Do not commit shots. -->
<!-- No visual change: write `N/A` and why. -->

## Testing

<!-- How you proved it works: scripts/check.sh and relevant seeded shots. The live Codex flow is a release check. -->

## Risk

<!-- What could break, for whom, and how to back it out. Say if the manifest changed (the approval fingerprint changes). -->

**Level:** <!-- Low, Medium, or High -->

## Checklist

- [ ] Small and focused; rebased on `origin/main`
- [ ] `sh scripts/check.sh` passes
- [ ] Before/after shots for UI changes, or `N/A` with reason
- [ ] README checked against this change (`node scripts/docs.mjs`, then the `readme-check` skill)
- [ ] Shots use seeded data only
- [ ] Self-reviewed for correctness (code-review)
- [ ] Passed ponytail-review on the final diff (no Must fix or Should fix left)
