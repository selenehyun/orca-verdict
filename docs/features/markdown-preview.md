# Markdown preview

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.19.0/all-files.gif" alt="Expand all files opens two folded guides, then pressing Preview with Shift held shows both as formatted pages." width="720">

Choose **Preview** in a Markdown file's header to read its formatted changes. The preview can mark individual words. Jump to a finding or line comment to return to **Code**.

The preview supports `.md` and `.markdown` files. Pictures from the repository show in place at the size the file gives them (`width` and `height` in pixels), up to 360 pixels high, and shrink to fit the page. When only that size changes, both sizes show, the old one outlined in red and the new one in green. A picture that could not be read leaves a dashed frame in its place, or a small icon in a sentence, with **Try again**: one press reads again all that failed in the file, each once it is near the screen. External pictures appear as links, and large Mermaid diagrams stay as code. See [Markdown previews in pull requests](../reference.md#github-pull-requests).

Hold **Shift** when clicking **Code** or **Preview**, or use **Shift+Enter** or **Shift+Space** on the focused choice, to switch all files with a preview in this review. Folded files stay folded.

To change the default, open **View settings → Editor settings** and choose **Code**, **Preview**, or **Last chosen** under **Markdown / HTML default view**. The last view you pick in a header, including with Shift, is shared by both formats the next time you open a review. A choice in the current review’s header takes precedence over the default.
