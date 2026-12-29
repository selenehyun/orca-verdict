# Moved code

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.16.0/moved-changes.gif" alt="A moved shipping function is highlighted at both locations, with two edited lines shown in diff colors." width="720">

Code cut in one place and pasted in another is blue instead of red and green, with a bar at its left, and only the lines changed on the way keep their colors. A title above it, at both ends, says what moved, the other location, the line range and how many lines were removed, added or edited on the way. Select the count to step through those changes. A line dropped on the way shows in red at the new place too. **View new place** and **View old place** bring the block along while the changed lines open or close. The edge and arrow distinguish the old place from the new one. Verdict marks only [moves it is sure of](../reference.md#moved-code).

When much of a review only moved, choose **Fold** or **Hide** for **Moved code** in **Editor settings…**. Folded, only the title stands at both ends, and a press opens the code. Hidden, the lines that only moved are gone and out of the line counts, and the file's title says how many, where a press shows them. Lines changed on the way, and lines with a finding, comment or note, [always show](../reference.md#moved-code).
