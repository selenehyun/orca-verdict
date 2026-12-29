---
name: regenerate-pictures
description: Rebuild and review Verdict's README and Orca plugin-page pictures after a product or picture design change.
metadata:
  internal: true
---

Run `node design/marketing/make.mjs` from the repository root with Node 24, Google Chrome and libwebp's `img2webp` (macOS: `brew install webp`). Set `CHROME` if Chrome is installed outside the location in `scripts/shots/chrome.sh`. Use a scratch checkout to compare with the published assets. The command captures the current editor with seeded reviews and replaces the pictures in `assets/readme/` and `assets/plugin-page/` once rendering succeeds. It uses mocked agent replies and a seeded PR recording.

If any of the six screens shown in the Orca directory have changed, retake all six right before release with `node design/marketing/make.mjs --plugin-page`. Add a folder path after `--plugin-page` to preview them there.
For the next release, retake them after #517, #518 and #524 merge.

Review the PNGs in both themes beside the published versions. Check the copy, finding and explanation cards, code and thread crops, and legibility at README and catalog widths. Play both WebPs through the loop and verify the stills show the delivered answer for reduced motion. Report visible differences and unexpected changes with the images for the owner to see before any refreshed pictures are merged.

The layouts and copy live in `design/marketing/src/`. `node scripts/docs.mjs --check` checks that every picture referenced by the README or manifest has a generator entry. Picture refreshes are manual.
