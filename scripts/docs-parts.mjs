// Generated parts of the README and docs pages: settings, commands and the minimum Orca version from
// orca-plugin.json, the MCP tools from mcp/tools.ts, the style guide's steps from scripts/style-policy.mjs. Plain JS: the `node` on PATH may be too old to load .ts.
import { STEPS } from './style-policy.mjs'

// `<workspace>` outside backticks would render as an HTML tag and vanish; `|` would split the cell.
const cell = (s) => s.replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\s*\n\s*/g, ' ')
const code = (v) => (v === '' ? 'empty' : '`' + String(v) + '`')
// The first sentence: up to the first ". " outside a parenthesis, or the whole text.
function firstSentence(s) {
  let depth = 0
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++
    else if (s[i] === ')') depth--
    else if (s[i] === '.' && depth === 0 && (s[i + 1] === ' ' || i === s.length - 1)) return s.slice(0, i + 1)
  }
  return s
}

function settingsTable(settings) {
  const rows = settings.map((s) => {
    const values = s.enum ? s.enum.map(code).join(', ') : s.type
    return `| \`${s.key}\` | ${s.default === undefined ? '' : code(s.default)} | ${values} | ${cell(`**${s.title}.** ${s.description ?? ''}`.trim())} |`
  })
  return ['| Setting | Default | Values | What it does |', '| --- | --- | --- | --- |', ...rows].join('\n')
}

function toolsTable(tools) {
  const rows = tools.map((t) => {
    const req = new Set(t.inputSchema.required ?? [])
    const args = Object.keys(t.inputSchema.properties ?? {}).map((k) => (req.has(k) ? `\`${k}\`` : `\`${k}?\``))
    return `| \`${t.name}\` | ${args.join(' ')} | ${cell(firstSentence(t.description))} |`
  })
  return ['| Tool | Arguments | What it does |', '| --- | --- | --- |', ...rows].join('\n')
}

/** What Settings shows, with descriptions in the reference. Two columns: a third is cut on GitHub on a phone. */
function settingsBrief(settings) {
  const rows = settings.map((s) => {
    const values = s.enum ? s.enum.map(code).join(', ') : s.type === 'boolean' ? 'on, off' : s.type === 'string' ? 'text' : s.type
    return `| ${cell(s.title)} | ${values} (default: ${typeof s.default === 'boolean' ? (s.default ? 'on' : 'off') : code(s.default ?? '')}) |`
  })
  return ['| Setting | Values |', '| --- | --- |', ...rows].join('\n')
}

const MAC = { Mod: '⌘', Alt: '⌥', Shift: '⇧', Ctrl: '⌃' }
function commandsTable({ commands, keybindings }) {
  const rows = commands.map((c) => {
    const keys = keybindings.filter((k) => k.command === c.id).map(({ key }) => {
      const parts = key.split('+')
      return `\`${parts.map((p) => MAC[p] ?? p).join('')}\` (\`${parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)).join('+')}\` on Windows and Linux)`
    })
    return `| **${cell(c.title)}** | ${keys.join(', ')} |`
  })
  return ['| Command | Shortcut |', '| --- | --- |', ...rows].join('\n')
}

const stepsTable = () => ['| | Step | Use it for |', '| --- | --- | --- |', ...Object.entries(STEPS).flatMap(([kind, list]) => list.map(([size, name, use], i) =>
  `| ${i ? '' : kind} | ${name ? `\`${name}\`${size && ` (${size})`}` : size} | ${use} |`))].join('\n')

/** The generated blocks of each file, by marker name. */
export function docParts(m, tools) {
  return {
    'README.md': { requirements: `- Orca \`${m.engines.orca}\`.` },
    'docs/features/commands.md': { commands: commandsTable(m.contributes) },
    'docs/features/mcp-tools.md': { tools: tools.map((t) => `\`${t.name}\``).join(', ') },
    'docs/features/settings.md': { settings: settingsBrief(m.contributes.settings) },
    'docs/reference.md': { settings: settingsTable(m.contributes.settings), tools: toolsTable(tools) },
    'docs/styleguide.md': { steps: stepsTable() }
  }
}

// Replaces what sits between `<!-- generated:<name> -->` and `<!-- /generated:<name> -->`; throws when a marker is missing.
export function renderDocs(doc, parts) {
  for (const [name, body] of Object.entries(parts)) {
    const open = `<!-- generated:${name} (scripts/docs.mjs; do not edit) -->`
    const close = `<!-- /generated:${name} -->`
    const a = doc.indexOf(open)
    const b = doc.indexOf(close)
    if (a < 0 || b < a) throw new Error(`missing ${open} … ${close}`)
    doc = doc.slice(0, a + open.length) + '\n\n' + body + '\n\n' + doc.slice(b)
  }
  return doc
}
