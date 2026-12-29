# Pull request row images

Rasterized with `rsvg-convert -w 32 -h 32` from the [Primer Octicons](https://github.com/primer/octicons/tree/main/icons) 16 px SVGs (MIT, see LICENSE). Add a fill to the paths before rasterizing.

| Image | Octicon | Light fill | Dark fill |
| --- | --- | --- | --- |
| open | git-pull-request-16 | #1a7f37 | #3fb950 |
| merged | git-merge-16 | #8250df | #a371f7 |
| closed | git-pull-request-closed-16 | #cf222e | #f85149 |
| draft | git-pull-request-draft-16 | #59636e | #9198a1 |
| passed | check-16 | #1a7f37 | #3fb950 |
| failed | x-16 | #cf222e | #f85149 |
| comments | comment-16 | #59636e | #9198a1 |
| running | circle | #9a6700 | #d29922 |

The running indicator uses a circle centered at (8, 8) with radius 4 in a 16 × 16 viewBox. The label dots use radius 7 in the same viewBox, their filename as the fill, and `rsvg-convert -w 16 -h 16`.
