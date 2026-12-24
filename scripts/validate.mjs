// node scripts/validate.mjs [plugin folder]: `orca plugin validate` with no error and no warning, on every file the entries load.
// Validate reads at most 64 files and 512 imports and then warns that it left some out. That one warning is accepted, and the
// files are validated again in groups small enough to be read whole: temporary plugins with the same manifest, the group's files
// as they are, and what those import emptied. A group that gets the warning too, a file in no group, or an import that validate
// cannot follow fails.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix, resolve } from 'node:path'
import ts from '../vendor/typescript/typescript.cjs'

const LEFT_OUT = /^host calls were checked in the first \d+ files \(.*\) the entries load; the rest were not checked$/
// Below Orca's 64 files and 512 imports, which also count each group's entries.
const MAX_FILES = 56, MAX_IMPORTS = 400
const SCRIPT = /<script([^>]*)>([^]*?)<\/script/gi, SRC = /\ssrc\s*=\s*["']?(?![a-z][\w+.-]*:|\/\/)([^"'\s>]+)/i
// The endings Orca tries for an import, in order (its src/shared/plugins/authoring/plugin-host-call-checks.ts).
const SUFFIXES = ['', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.jsx', '/index.js']
const GUARD = /\bhost\s*\??\.\s*has\s*(?:\?\.\s*)?\([^)]*\)/g

const root = resolve(process.argv[2] ?? '.')
const manifest = JSON.parse(readFileSync(join(root, 'orca-plugin.json'), 'utf8'))
const { panels = [], customEditors = [] } = manifest.contributes
const isHtml = (file) => /\.html?$/i.test(file)

function validate(folder) {
  let out
  try {
    out = execFileSync(process.env.ORCA_CLI_COMMAND || 'orca', ['plugin', 'validate', folder, '--json'], { encoding: 'utf8', timeout: 60_000 })
  } catch (error) {
    out = error.stdout // an invalid plugin: its errors are in the answer
    if (!out) throw error
  }
  const { result, error } = JSON.parse(out)
  const { valid, errors = [], warnings = [] } = result ?? error.data ?? { errors: [error.message] }
  return [...errors, ...warnings, ...(valid || errors.length ? [] : ['not valid'])]
}

const texts = new Map()
const read = (file) => texts.get(file) ?? texts.set(file, readFileSync(join(root, file), 'utf8')).get(file)
const find = (from, name) => SUFFIXES.map((suffix) => posix.join(name.startsWith('/') ? '.' : posix.dirname(from), name.split(/[?#]/)[0] + suffix))
  .find((file) => !file.startsWith('../') && existsSync(join(root, file)) && statSync(join(root, file)).isFile())
/** The relative names a file imports, by a full parse: a quicker reader takes a backtick in a regex for the start of a string. */
function namesIn(file, code) {
  const names = []
  const visit = (node) => {
    let name = ts.isCallExpression(node) ? (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.text === 'require') && node.arguments[0]
      : ts.isImportTypeNode(node) ? node.argument.literal : ts.isExternalModuleReference(node) ? node.expression : node.moduleSpecifier
    // Orca follows any argument that starts with a string, such as './x' as string.
    while (name && !ts.isStringLiteralLike(name)) name = name.expression ?? name.left
    if (name && /^\.\.?\//.test(name.text)) names.push(name.text)
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, code, ts.ScriptTarget.Latest))
  return names
}
const problems = []
const importsOf = (file) => (isHtml(file) ? [...read(file).replace(/<!--[^]*?-->/g, '').matchAll(SCRIPT)].flatMap(([, tag, code]) => [SRC.exec(tag)?.[1] ?? [], namesIn('page.js', code)].flat()) : namesIn(file, read(file))).flatMap((name) => {
  const found = find(file, name)
  if (!found) problems.push(`${file}: imports ${name}, which validate cannot follow (for a folder, name its index file)`)
  return found ?? []
})

/** Each file with the entry that loads it: a call is allowed or not by where it runs. */
const loaded = [], seen = new Set()
for (const [surface, path] of [['worker', manifest.main], ...panels.map((p) => ['panel', p.entry]), ...customEditors.map((e) => ['editor', e.entry])]) {
  if (!path) continue
  const entry = posix.normalize(path)
  for (const queue = [entry]; queue.length;) {
    const file = queue.shift()
    if (seen.has(`${surface}:${file}`)) continue
    seen.add(`${surface}:${file}`)
    const imports = importsOf(file)
    loaded.push({ entry, file, imports })
    queue.push(...imports)
  }
}

const groups = []
for (const one of loaded) {
  const fits = (group) => new Set(group.flatMap(({ entry, file, imports }) => [entry, file, ...imports])).size <= MAX_FILES && group.reduce((n, { imports }) => n + 1 + imports.length, 0) <= MAX_IMPORTS
  const last = groups.at(-1)
  if (last && fits([...last, one])) last.push(one)
  else groups.push([one])
}

const entries = [...new Set(loaded.map(({ entry }) => entry))]
// A guard in one file covers a call in another, so each group has them all.
const guards = [...new Set(loaded.flatMap(({ file }) => read(file).replace(/\/\*[^]*?\*\/|\/\/.*/g, '').match(GUARD) ?? []))]
const { icon, cover, screenshots, ...plain } = manifest
function validateGroup(group) {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-validate-'))
  try {
    const put = (file, text) => (mkdirSync(dirname(join(folder, file)), { recursive: true }), writeFileSync(join(folder, file), text))
    put('orca-plugin.json', JSON.stringify({ ...plain, contributes: { panels, customEditors } }))
    for (const file of group.flatMap(({ imports }) => imports)) put(file, '')
    for (const { file } of group) put(file, read(file))
    for (const entry of entries) {
      const own = group.some(({ file }) => file === entry) ? read(entry) : ''
      const more = [...guards.map((guard) => `orca.${guard}`), ...group.filter((x) => x.entry === entry && x.file !== entry).map(({ file }) => {
        const to = posix.relative(posix.dirname(entry), file)
        return `import '${to.startsWith('.') ? to : './' + to}'`
      })].join('\n')
      put(entry, `${own}\n${isHtml(entry) ? `<script type="module">0\n${more}</script>` : more}`)
    }
    return validate(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const start = Date.now()
problems.push(...validate(root).filter((text) => !LEFT_OUT.test(text)))
const whole = Date.now() - start
groups.forEach((group, i) => problems.push(...validateGroup(group).map((text) => `group ${i + 1} of ${groups.length}: ${text}`)))
const grouped = new Set(groups.flat().map(({ entry, file }) => `${entry}:${file}`))
for (const { entry, file } of loaded) if (!grouped.has(`${entry}:${file}`)) problems.push(`${file}: in no group`)
if (problems.length) {
  console.error([...new Set(problems)].join('\n'))
  process.exitCode = 1
} else console.log(`validate: no problem in ${new Set(loaded.map(({ file }) => file)).size} files, in ${groups.length} groups (${whole} ms for the whole, ${Date.now() - start - whole} ms for the groups)`)
