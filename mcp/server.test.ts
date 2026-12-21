// A long agent session keeps one MCP server process: it must pick up changed tools without a restart.
import { DATA_DIR } from '../src/build.mjs'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'

test('the running server imports mcp/tools.mjs again once it changes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-reload-'))
  const here = (f: string) => fileURLToPath(new URL(f, import.meta.url))
  const mcp = join(dir, 'mcp')
  await mkdir(mcp)
  await mkdir(join(dir, 'src'))
  await writeFile(join(mcp, 'server.mjs'), await readFile(here('./server.mjs'), 'utf8'))
  await writeFile(join(dir, 'src', 'build.mjs'), await readFile(here('../src/build.mjs'), 'utf8'))
  const stub = (v: number) => `export class ToolError extends Error { name = 'ToolError' }
export const TOOLS = [{ name: 'v${v}', inputSchema: { type: 'object' } }]
export async function callTool(name) { if (name === 'bad') throw new ToolError('bad v${v}'); return { v: ${v} } }\n`
  await writeFile(join(mcp, 'tools.mjs'), stub(1))
  const child = spawn(process.execPath, [join(mcp, 'server.mjs')], { cwd: dir, env: { ...process.env, HOME: dir, CLAUDE_CODE_SESSION_ID: 's1' }, stdio: ['pipe', 'pipe', 'inherit'] })
  let buf = ''
  const waiting = new Map<number, (m: { result: { tools?: { name: string }[]; structuredContent?: unknown; isError?: boolean; content: { text: string }[] } }) => void>()
  child.stdout.on('data', (c) => {
    buf += c
    for (let i; (i = buf.indexOf('\n')) >= 0; ) {
      const m = JSON.parse(buf.slice(0, i))
      buf = buf.slice(i + 1)
      waiting.get(m.id)?.(m)
    }
  })
  let n = 0
  const rpc = (method: string, params?: unknown) => new Promise<Parameters<NonNullable<ReturnType<typeof waiting.get>>>[0]>((r) => (waiting.set(++n, r), child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n')))
  try {
    // The instructions every session carries stay short and point at the on-demand guide.
    const init = (await rpc('initialize')).result as unknown as { instructions: string }
    assert.match(init.instructions, /review_guide/)
    assert.ok(init.instructions.length < 600, `instructions are ${init.instructions.length} characters`)
    assert.deepEqual((await rpc('tools/call', { name: 'x' })).result.structuredContent, { v: 1 })
    // The plugin is updated while the session runs: same process, new tools.
    await writeFile(join(mcp, 'tools.mjs'), stub(2))
    const later = new Date(Date.now() + 2000)
    await utimes(join(mcp, 'tools.mjs'), later, later)
    assert.deepEqual((await rpc('tools/call', { name: 'x' })).result.structuredContent, { v: 2 })
    assert.deepEqual((await rpc('tools/list')).result.tools?.map((t) => t.name), ['v2'])
    // What it listed is recorded for its session, so the editor can tell a session that lacks a tool.
    assert.deepEqual(JSON.parse(await readFile(join(dir, DATA_DIR, 'sessions', 's1.json'), 'utf8')), { tools: ['v2'] })
    const bad = (await rpc('tools/call', { name: 'bad' })).result
    assert.equal(bad.isError, true)
    assert.equal(bad.content[0].text, 'bad v2')
  } finally {
    child.kill()
    await rm(dir, { recursive: true, force: true })
  }
})
