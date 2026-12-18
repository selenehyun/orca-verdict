import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { assert, test } from 'orca/testing'
import { TOOLS } from '../mcp/tools'
import { renderDocs, settingsTable } from './docs'

const root = resolve(new URL('../', import.meta.url).pathname)
const read = (p: string) => readFileSync(resolve(root, p), 'utf8')

test('docs/reference.md matches orca-plugin.json and mcp/tools.ts (fix: scripts/build-mcp.sh && node scripts/docs.mjs)', () => {
  const doc = read('docs/reference.md')
  assert.equal(doc, renderDocs(doc, JSON.parse(read('orca-plugin.json')), TOOLS as never))
})

test('the settings table escapes pipes and shows an empty default as empty', () => {
  const t = settingsTable([{ key: 'k', title: 'T', description: 'a | b', type: 'string', default: '' }])
  assert.ok(t.endsWith('| `k` | empty | string | **T.** a \\| b |'), t)
})
