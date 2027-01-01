# Settings

Find these under Settings → Plugins → Verdict. The [reference](../reference.md#settings) says what each one does.

The gear at the right end of the review header opens **View settings**. Choose Unified or Split, set the cursor's guidance level and color, or open **Guides** to replay the first look or a feature card. Guides whose targets are unavailable in the review are disabled. **Editor settings…** has formatting changes, moved code, the view Markdown and HTML files open in, Focus view, who last changed a line, and Explanations. To [change a review shortcut](../reference.md#changing-keys), choose **Change shortcuts…**, press an action's key, then press the new one.

In **Cursor features**, **npm type downloads (beta)** is off by default and asks before the first download. See [Type on hover](types.md#npm-type-downloads-beta).

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/guide.gif" alt="Guide cards point at the code and at Submit review, then Moved code is picked under Guides and its card opens beside the moved lines." width="720">

<!-- generated:settings (scripts/docs.mjs; do not edit) -->

| Setting | Default | Values |
| --- | --- | --- |
| Default diff layout | `unified` | `unified`, `split` |
| Before/after images | `press` | `press`, `automatic` |
| Agent cursor: guidance level | `active` | `off`, `quiet`, `normal`, `active` |
| Agent cursor: selection explanations | on | on, off |
| Agent cursor: usages and definition | on | on, off |
| Shared type server (beta) | off | on, off |
| Symbol lookup with mismatched packages (beta) | off | on, off |
| Agent cursor: answer bubbles | on | on, off |
| Agent cursor: evidence location | on | on, off |
| Agent cursor: change summaries | on | on, off |
| Agent cursor: next location | on | on, off |
| Changed behavior | on | on, off |
| Agent cursor: usage record | on | on, off |
| Agent cursor: color | `purple` | `purple`, `blue`, `teal`, `green`, `amber`, `orange`, `pink`, `accent` |
| Agent for the plugin's own calls | `auto` | `auto`, `claude`, `codex` |
| Agent cursor: director model | `recommended` | text |
| Agent cursor: director effort | `low` | `low`, `medium`, `high` |
| Explain on the spot: model | `recommended` | text |
| Explain on the spot: effort | `low` | `low`, `medium`, `high` |
| Check on the spot: model | `recommended` | text |
| Check on the spot: effort | `medium` | `low`, `medium`, `high` |
| claude CLI path | empty | text |
| codex CLI path | empty | text |
| Agent to open | empty | text |
| Automatic PR review opening | on | on, off |
| Agent cursor: record director traces | off | on, off |
| Key: Next finding | `J` | text |
| Key: Previous finding | `K` | text |
| Key: Next file | `Shift+J` | text |
| Key: Previous file | `Shift+K` | text |
| Key: Accept | `A` | text |
| Key: Dismiss | `D` | text |
| Key: Comment | `C` | text |
| Key: Undo | `U` | text |
| Key: Next new | `N` | text |
| Key: Fix again | `R` | text |
| Key: Select | `X` | text |
| Key: Unified / split | `S` | text |
| Key: Unified / split, this file | `Shift+S` | text |
| Key: Fold or open the list | `B` | text |
| Key: Focus view | `F` | text |
| Key: Open file | `O` | text |
| Key: Step-by-step | `E` | text |
| Key: Ask | `?` | text |
| Key: Line history | `T` | text |
| Key: Explanations | `M` | text |
| Key: Show the guide again | `H` | text |
| Key: Cursor guide | `L` | text |
| Key: Viewed | `V` | text |

<!-- /generated:settings -->
