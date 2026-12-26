/** A minimal MCP server over stdio (newline-delimited JSON-RPC 2.0), no dependencies.
 *  Built into mcp/server.mjs with esbuild (see README); Orca starts that file with `node`.
 *  An agent session keeps this process for hours: the tools live in mcp/tools.mjs (its own bundle) and are
 *  imported again whenever that file changes, so a long session always runs the current tools and format. */
import { MCP_NAME } from '../src/build.mjs'
import { createInterface } from 'node:readline'
import { stat } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { homedir } from 'node:os'
import type * as Tools from './tools'
import { recordSession } from '../src/ask-reply'
import type { AnswerAgentId } from '../src/format'

let agentId: AnswerAgentId | undefined

const TOOLS_URL = new URL('./tools.mjs', import.meta.url)
let loaded: { mtime: number; mod: Promise<typeof Tools> } | undefined
let tries = 0
async function tools(): Promise<typeof Tools> {
  const mtime = (await stat(fileURLToPath(TOOLS_URL))).mtimeMs
  // The query makes Node load the changed file as a new module (its cache is per URL).
  if (loaded?.mtime !== mtime) {
    const now = (loaded = { mtime, mod: import(`${TOOLS_URL.href}?v=${mtime}-${tries++}`) as Promise<typeof Tools> })
    // Read while it was being replaced: the next call reads it again, at a new URL (Node keeps a failed module too).
    now.mod.catch(() => loaded === now && (loaded = undefined))
  }
  return loaded.mod
}

const VERSION = '0.12.1'
type Msg = { jsonrpc: '2.0'; id?: number | string | null; method?: string; params?: Record<string, unknown> }

const send = (msg: unknown): void => void process.stdout.write(JSON.stringify(msg) + "\n")
const reply = (id: Msg['id'], result: unknown) => send({ jsonrpc: '2.0', id, result })
const error = (id: Msg['id'], code: number, message: string) => send({ jsonrpc: '2.0', id, error: { code, message } })

async function handle(msg: Msg): Promise<void> {
  const { id, method, params } = msg
  if (id === undefined || id === null) return // notifications (initialized, cancelled) need no answer
  switch (method) {
    case 'initialize': {
      const name = (params?.clientInfo as { name?: unknown } | undefined)?.name
      agentId = name === 'claude-code' ? 'claude' : name === 'codex-mcp-client' ? 'codex' : undefined
      return reply(id, {
        protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: MCP_NAME, version: VERSION },
        // Short on purpose: every session pays for these; the full guide is the review_guide tool.
        instructions:
          'Verdict is a code review inbox in Orca: you write findings on a diff, the person decides on each in Orca, you answer and fix. Call review_guide before your first Verdict step, even when a prompt names another tool, and again when its text is no longer in your context. Order: review_get_ledger, then review_create or review_import, tell the person to open it in Orca, poll review_get_decisions and review_get_explain_requests, and once submitted fix accepted findings and call review_attach_fix. When a Verdict prompt names a tool, call that tool. For a REVIEW.md: review_guide topic init-review-md.'
      })
    }
    case 'ping':
      return reply(id, {})
    case 'tools/list': {
      const list = (await tools()).TOOLS
      // Lets the editor tell a session that predates a tool (it never recorded one) to restart.
      const sid = process.env.CLAUDE_CODE_SESSION_ID
      if (sid) await recordSession(homedir(), sid, list.map((x) => x.name)).catch(() => null)
      return reply(id, { tools: list })
    }
    case 'tools/call':
      try {
        const ctx = { cwd: process.cwd(), agentId }
        const out = await (await tools()).callTool(String(params?.name), params?.arguments, ctx)
        return reply(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out })
      } catch (e) {
        // Tool failures go back to the agent as a result it can read and correct, per MCP.
        const message = (e as Error)?.name === 'ToolError' ? (e as Error).message : `internal error: ${(e as Error).message}`
        return reply(id, { content: [{ type: 'text', text: message }], isError: true })
      }
    default:
      return error(id, -32601, `method not found: ${method}`)
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return
  let msg: Msg
  try {
    msg = JSON.parse(line)
  } catch {
    return error(null, -32700, 'parse error')
  }
  // `null`, a number or a batch array is valid JSON but no request: answered, never crashing the server.
  if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) return error(null, -32600, 'invalid request')
  void handle(msg).catch((e: Error) => error(msg.id ?? null, -32603, e.message))
})
