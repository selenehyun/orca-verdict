# Settings

Find these under Settings → Plugins → Verdict. The [reference](../reference.md#settings) says what each one does.

The gear at the right end of the review header opens **View settings**. Choose Unified or Split, set the cursor's guidance level and color, or open **Guides** to replay the first look or a feature card. Guides whose targets are unavailable in the review are disabled. **Editor settings…** has formatting changes, moved code, the view Markdown and HTML files open in, Focus view, who last changed a line, and Explanations. To [change a review shortcut](../reference.md#changing-keys), choose **Change shortcuts…**, press an action's key, then press the new one.

In **Cursor features**, **npm type downloads (beta)** is off by default and asks before the first download. Verdict sends package names and versions to registry.npmjs.org. npm also sees your IP address. Other private package names may be sent, including when you review a private repository. See [Type on hover](types.md#npm-type-downloads-beta).

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/guide.gif" alt="Guide cards point at the code and at Submit review, then Moved code is picked under Guides and its card opens beside the moved lines." width="720">

<!-- generated:settings (scripts/docs.mjs; do not edit) -->

| Setting | Values |
| --- | --- |
| Default diff layout | `unified`, `split` (default: `unified`) |
| Before/after images | `press`, `automatic` (default: `press`) |
| Agent cursor: guidance level | `off`, `quiet`, `normal`, `active` (default: `active`) |
| Agent cursor: selection explanations | on, off (default: on) |
| Agent cursor: usages and definition | on, off (default: on) |
| Shared type server (beta) | on, off (default: off) |
| Symbol lookup with mismatched packages (beta) | on, off (default: off) |
| Agent cursor: answer bubbles | on, off (default: on) |
| Agent cursor: evidence location | on, off (default: on) |
| Agent cursor: change summaries | on, off (default: on) |
| Agent cursor: next location | on, off (default: on) |
| Changed behavior | on, off (default: on) |
| Agent cursor: usage record | on, off (default: on) |
| Agent cursor: color | `purple`, `blue`, `teal`, `green`, `amber`, `orange`, `pink`, `accent` (default: `purple`) |
| Agent for the plugin's own calls | `auto`, `claude`, `codex` (default: `auto`) |
| Agent cursor: director model | text (default: `recommended`) |
| Agent cursor: director effort | `low`, `medium`, `high` (default: `low`) |
| Explain on the spot: model | text (default: `recommended`) |
| Explain on the spot: effort | `low`, `medium`, `high` (default: `low`) |
| Check on the spot: model | text (default: `recommended`) |
| Check on the spot: effort | `low`, `medium`, `high` (default: `medium`) |
| claude CLI path | text (default: empty) |
| codex CLI path | text (default: empty) |
| Agent to open | text (default: empty) |
| Automatic PR review opening | on, off (default: on) |
| Agent cursor: record director traces | on, off (default: off) |
| Key: Next finding | text (default: `J`) |
| Key: Previous finding | text (default: `K`) |
| Key: Next file | text (default: `Shift+J`) |
| Key: Previous file | text (default: `Shift+K`) |
| Key: Accept | text (default: `A`) |
| Key: Dismiss | text (default: `D`) |
| Key: Comment | text (default: `C`) |
| Key: Undo | text (default: `U`) |
| Key: Next new | text (default: `N`) |
| Key: Fix again | text (default: `R`) |
| Key: Select | text (default: `X`) |
| Key: Unified / split | text (default: `S`) |
| Key: Unified / split, this file | text (default: `Shift+S`) |
| Key: Fold or open the list | text (default: `B`) |
| Key: Focus view | text (default: `F`) |
| Key: Open file | text (default: `O`) |
| Key: Step-by-step | text (default: `E`) |
| Key: Ask | text (default: `?`) |
| Key: Line history | text (default: `T`) |
| Key: Explanations | text (default: `M`) |
| Key: Show the guide again | text (default: `H`) |
| Key: Cursor guide | text (default: `L`) |
| Key: Viewed | text (default: `V`) |

<!-- /generated:settings -->
