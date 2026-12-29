---
name: readme-check
description: Check that README.md still tells the truth after a change to this repository. Use before opening a PR that changes what people see or can do (editor UI, keys, commands, settings, MCP tools, requirements, GitHub or agent behaviour), and when asked whether the README is up to date.
metadata:
  internal: true
---

`node scripts/docs.mjs` updates the generated blocks and checks links and local pictures. This skill checks whether the prose and release GIFs still match the product.

1. List what your change does for a person, from `git diff origin/main...` and not from memory: what they can newly do, what works differently, what is gone.
2. Read `README.md` and the affected pages in `docs/features/`, including their image alt texts and any affected `alt` in `orca-plugin.json`. For every sentence your list touches, find the code that makes it true. Fix or delete each sentence you cannot confirm.
3. Put usage details on the relevant feature page and deeper behavior in `docs/reference.md`. Check that file too where your change touches it.
4. Keep the README as it is written: plain English, what the person gets, no change history, no internals. It should not grow with every PR, so prefer rewording a sentence to adding one.
5. Run `node scripts/docs.mjs` and look at every changed image and every GIF whose feature changed. Each must show what its text promises, with no real repository's data. A GIF can only be replaced after the release, so name in the PR body each one that your change makes outdated.

Tick the PR template's README box only after these steps.
