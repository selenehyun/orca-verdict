// Generated parts of docs/reference.md: the settings table from orca-plugin.json and the MCP tool list from
// mcp/tools.ts. No imports, so `node scripts/docs.mjs` can load this file as is (Node strips the types).

type Setting = { key: string; title: string; description?: string; type: string; default?: unknown; enum?: unknown[] }
type Tool = { name: string; description: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] } }

// `<workspace>` outside backticks would render as an HTML tag and vanish; `|` would split the cell.
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\s*\n\s*/g, ' ')
const code = (v: unknown) => (v === '' ? 'empty' : '`' + String(v) + '`')
// The first sentence: up to the first ". " outside a parenthesis, or the whole text.
function firstSentence(s: string): string {
  let depth = 0
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++
    else if (s[i] === ')') depth--
    else if (s[i] === '.' && depth === 0 && (s[i + 1] === ' ' || i === s.length - 1)) return s.slice(0, i + 1)
  }
  return s
}

export function settingsTable(settings: Setting[]): string {
  const rows = settings.map((s) => {
    const values = s.enum ? s.enum.map(code).join(', ') : s.type
    return `| \`${s.key}\` | ${s.default === undefined ? '' : code(s.default)} | ${values} | ${cell(`**${s.title}.** ${s.description ?? ''}`.trim())} |`
  })
  return ['| Setting | Default | Values | What it does |', '| --- | --- | --- | --- |', ...rows].join('\n')
}

export function toolsTable(tools: Tool[]): string {
  const rows = tools.map((t) => {
    const req = new Set(t.inputSchema.required ?? [])
    const args = Object.keys(t.inputSchema.properties ?? {}).map((k) => (req.has(k) ? `\`${k}\`` : `\`${k}?\``))
    return `| \`${t.name}\` | ${args.join(' ')} | ${cell(firstSentence(t.description))} |`
  })
  return ['| Tool | Arguments | What it does |', '| --- | --- | --- |', ...rows].join('\n')
}

// Replaces what sits between `<!-- generated:<name> -->` and `<!-- /generated:<name> -->`; throws when a marker is missing.
export function renderDocs(doc: string, manifest: { contributes: { settings: Setting[] } }, tools: Tool[]): string {
  const parts: Record<string, string> = { settings: settingsTable(manifest.contributes.settings), tools: toolsTable(tools) }
  for (const [name, body] of Object.entries(parts)) {
    const open = `<!-- generated:${name} (scripts/docs.mjs; do not edit) -->`
    const close = `<!-- /generated:${name} -->`
    const a = doc.indexOf(open)
    const b = doc.indexOf(close)
    if (a < 0 || b < a) throw new Error(`docs/reference.md: missing ${open} … ${close}`)
    doc = doc.slice(0, a + open.length) + '\n\n' + body + '\n\n' + doc.slice(b)
  }
  return doc
}
