import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { MCP_NAME, PR_FORM_EXT, REVIEW_EXT } from '../src/build.mjs'

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
const server = new RegExp([
  `mcp__${MCP_NAME}__`,
  `\\b${MCP_NAME} MCP\\b`,
  `\\bMCP (?:server )?${MCP_NAME}\\b`,
  `(?:name|server|serverName|VERDICT_MCP_NAME)["']?\\s*[:=]\\s*["'${'`'}]${MCP_NAME}["'${'`'}]`
].join('|'), 'i')
let failed = false
for (const file of new Set(files.split('\0').filter(Boolean))) {
  if (!/\.(?:[cm]?js|[cm]?ts|json|sh|ya?ml)$/.test(file)) continue
  // Orca reads the installed manifest separately; dev.mjs verifies that its settings match.
  if (file === 'orca-plugin.json' || file === 'src/build.mjs') continue
  if (!existsSync(file)) continue
  const text = readFileSync(file, 'utf8')
  if (text.includes(REVIEW_EXT) || (file !== 'scripts/dev.test.mjs' && text.includes(PR_FORM_EXT)) || server.test(text)) {
    console.error(file + ': use the build constants for review extensions and MCP server names')
    failed = true
  }
}
if (failed) process.exitCode = 1
