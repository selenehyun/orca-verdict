// The editor as one file for the scenes (build.sh). Orca serves each file of the editor as a module of its own, so a `const` that is read
// before its module ran throws there. esbuild makes such a `const` a `var` in a bundle, which hides that; rolldown keeps it.
export default {
  input: process.env.ENTRY || 'editor/main.ts', // another file to bundle in its place: parts.sh
  // Loaded from the page's /vendor.
  external: [/\/vendor\/(mermaid\/mermaid|monaco\/monaco)\.js$/],
  output: { file: `${process.env.SHOTS_DIR || '.shots'}/main.js` },
  // Either would drop or replace a read that throws in Orca.
  treeshake: false,
  optimization: { inlineConst: false },
  tsconfig: false // it extends a file that only `orca plugin types` writes
}
