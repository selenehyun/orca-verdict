// Writes the generated parts of docs/reference.md (settings from orca-plugin.json, MCP tools from the bundled
// mcp/tools.mjs, so run scripts/build-mcp.sh first). src/docs.test.ts fails while the file is out of date.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { TOOLS } from '../mcp/tools.mjs'
import { renderDocs } from '../src/docs.ts'

const root = join(import.meta.dirname, '..')
const file = join(root, 'docs', 'reference.md')
writeFileSync(file, renderDocs(readFileSync(file, 'utf8'), JSON.parse(readFileSync(join(root, 'orca-plugin.json'), 'utf8')), TOOLS))
