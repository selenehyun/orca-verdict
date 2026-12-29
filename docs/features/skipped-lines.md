# Skipped lines

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.16.0/skipped-lines.gif" alt="The gap between shelf calls opens to show the intervening lines and folds closed again." width="720">

An `@@` row between two hunks is a faint blue band that stands for the lines the diff leaves out. Drag its upper or lower edge in either direction to show them one by one. Drag back to hide them. A comment or finding on the way appears as far as you drag. Let go once half of it shows and it opens, before that it closes. An edge remembers its opening direction until its lines are all closed. Click an edge to show 20 lines. The button in its line-number column shows all of them, and folds them again. You can ask your agent about them, but [GitHub takes no comments there](../reference.md#skipped-lines). The lines stay folded until their text is ready. If the file cannot be read, the band says why.
