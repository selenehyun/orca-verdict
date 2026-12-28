// Bundled into vendor/monaco/monaco.js by scripts/vendor-monaco.sh: editor core, diff editor and the languages a review shows.
export * from 'monaco-editor/esm/vs/editor/edcore.main.js';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/scss/scss.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/less/less.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/mdx/mdx.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/shell/shell.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/go/go.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/rust/rust.contribution.js';
import { languages } from 'monaco-editor/esm/vs/editor/edcore.main.js';
// JSON has no Monarch grammar; its tokenizer lives in language/json and runs on the main thread.
import { createTokenizationSupport } from 'monaco-editor/esm/vs/language/json/tokenization.js';
languages.register({ id: 'json', extensions: ['.json', '.jsonc'], aliases: ['JSON'] });
languages.setTokensProvider('json', createTokenizationSupport(true));
