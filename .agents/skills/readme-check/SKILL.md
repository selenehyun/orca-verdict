---
name: readme-check
description: Check that README.md still tells the truth after a change to this repository. Use before opening a PR that changes what people see or can do (editor UI, keys, commands, settings, MCP tools, requirements, GitHub or agent behaviour), and when asked whether the README is up to date.
metadata:
  internal: true
---

`node scripts/docs.mjs` keeps the README's tables, tool list and images right. This covers what it cannot: whether the sentences are still true.

1. List what your change does for a person, from `git diff origin/main...` and not from memory: what they can newly do, what works differently, what is gone.
2. Read all of `README.md` once, including the image alt texts and their `alt` in `orca-plugin.json`. For every sentence your list touches, find the code that makes it true. Fix or delete each sentence you cannot confirm.
3. Look for what is missing. Add a sentence only if a person choosing or using Verdict needs it; details go in `docs/reference.md`. Check that file too where your change touches it.
4. Keep the README as it is written: plain English, what the person gets, no change history, no internals. It should not grow with every PR, so prefer rewording a sentence to adding one.
5. Run `node scripts/docs.mjs` and look at every image it says it updated. Each must show what its text promises, with no real repository's data.

Tick the PR template's README box only after these steps.
