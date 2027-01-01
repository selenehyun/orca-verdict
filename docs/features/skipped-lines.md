# Skipped lines

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/skipped-lines.gif" alt="Dragging a gap’s edge shows three of the lines a diff skips, a button shows all seven, and the same button folds them again." width="720">

An `@@` row between two hunks is a faint blue band that stands for the lines the diff leaves out. Drag its upper or lower edge in either direction to show them one by one. Drag back to hide them. A comment or finding on the way appears as far as you drag. The card opens when you let go with at least half of it showing. If it’s taller than the view, half the view is enough. Let go sooner and the card closes. An edge remembers its opening direction until its lines are all closed. Click an edge to show up to 20 lines. The button in its line-number column shows all of them, and folds them again. You can ask your agent about them, but [GitHub takes no comments there](../reference.md#skipped-lines). The lines stay folded until their text is ready. If the file cannot be read, the band says why.

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.18.1/skipped-comment.gif" alt="Dragging the edge of skipped lines uncovers a finding under the pointer. Let go past half, it opens. Dragged back and let go before half, it closes." width="720">
