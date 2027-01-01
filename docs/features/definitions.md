# Definitions and usages

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.20.1/definitions.gif" alt="A name in the diff leads to its definition in the whole file. Back to the line you were on returns to the diff, where its confirmed usages in three files open under the line." width="720">

Hold `⌘` (`Ctrl` on Windows and Linux) and click a name in the diff, or click the name and press `F12`. Verdict opens the definition in the diff or, if the PR leaves the definition unchanged, in the whole file at the reviewed commit. On the definition itself, and on any name with `⇧F12`, it opens the confirmed usages under the line as VSCode does, this PR's first. In the whole file, `Esc` returns you to the line where you started, and `O` opens the file in Orca's editor. The path of an imported file leads to that file, including stylesheets and SVGs imported through aliases in the config that owns the importing file. If TypeScript finds the asset's declaration, the definition leads there. A class of a CSS module (`styles.card`) leads to its rules when the import has no query or fragment. It works for TypeScript and JavaScript; other languages aren't supported yet. See [what it can and can't find](../reference.md#definitions-and-usages).

## Usages outside a pull request

When an exported function, type, class or constant has another name, other parameters or another type, or is gone, faint text at the end of its line says so and how many places outside the pull request use it, such as **Parameter added · used in 4 places outside this PR**. Press it, or `Tab` to it from the code, to see those places. Files outside the pull request come first, followed by changed files. It needs a local clone. See [what counts](../reference.md#where-a-changed-export-is-used).

A `package.json` says the same of a package whose version changed, or that was removed while code still imports it. For example, **Version changed · imported in 9 places outside this PR**. See [which imports count](../reference.md#where-a-changed-package-is-imported).
