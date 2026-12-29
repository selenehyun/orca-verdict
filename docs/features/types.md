# Type on hover

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.14.0/types.gif" alt="Hovering over taxFor opens its function signature and documentation." width="720">

Rest the pointer on a name in TypeScript or JavaScript code, and a box shows its type, signature and doc comment, as in VSCode. When a lookup takes a while, the box beside the name says it is looking up the type. If the reviewed commit is missing, Verdict tries to get it from GitHub when you look up a type or definition. For the name at the caret press `⌘K ⌘I` (`Ctrl+K Ctrl+I`); `Esc` closes the box. A name on a deleted line is read in the code before the change. When a missing file, package or compiler setting could change the answer, no type shows; when the cause is certain, such as a package that isn't installed, [the box says it](../reference.md#type-on-hover).

The optional [shared type server beta](../reference.md#shared-type-server-beta) uses one local server for type and definition lookups across reviews. Verdict’s existing search finds usages. Turn it on in **Cursor features** to let Verdict download it, or install it yourself with `npm install -g shared-tsserver` and then turn it on.
