/** A minimal MCP server over stdio (newline-delimited JSON-RPC 2.0), no dependencies.
 *  Built into mcp/server.mjs with esbuild (see README); Orca starts that file with `node`.
 *  An agent session keeps this process for hours: the tools live in mcp/tools.mjs (its own bundle) and are
 *  imported again whenever that file changes, so a long session always runs the current tools and format. */
import { createInterface } from 'node:readline'
import { stat } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { homedir } from 'node:os'
import type * as Tools from './tools'
import { recordSession } from '../src/ask-reply'

const TOOLS_URL = new URL('./tools.mjs', import.meta.url)
let loaded: { mtime: number; mod: Promise<typeof Tools> } | undefined
async function tools(): Promise<typeof Tools> {
  const mtime = (await stat(fileURLToPath(TOOLS_URL))).mtimeMs
  // The query makes Node load the changed file as a new module (its cache is per URL).
  if (loaded?.mtime !== mtime) loaded = { mtime, mod: import(`${TOOLS_URL.href}?v=${mtime}`) as Promise<typeof Tools> }
  return loaded.mod
}

const VERSION = '0.3.0'
type Msg = { jsonrpc: '2.0'; id?: number | string | null; method?: string; params?: Record<string, unknown> }

const send = (msg: unknown): void => void process.stdout.write(JSON.stringify(msg) + "\n")
const reply = (id: Msg['id'], result: unknown) => send({ jsonrpc: '2.0', id, result })
const error = (id: Msg['id'], code: number, message: string) => send({ jsonrpc: '2.0', id, error: { code, message } })

async function handle(msg: Msg): Promise<void> {
  const { id, method, params } = msg
  if (id === undefined || id === null) return // notifications (initialized, cancelled) need no answer
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'verdict', version: VERSION },
        instructions:
          'Code review inbox. Call review_get_ledger first (what the person already decided on this branch), then review_create a review (each finding with its basis, reach and the flagged line verbatim in quote, written as consequence title / background / message / consequence / suggestion, plus a one-sentence claim step), or review_import a self-review or code-review report; tell the human to open it in Orca, then poll review_get_decisions and review_get_explain_requests: classify each of comments[] as a question (answer it with review_answer) or an instruction/note (apply it when fixing; reply only if handedOver), answer explain requests with review_add_explain_steps (code steps and traces with snippets copied from the real files), and once status is "submitted" fix accepted findings (a decide finding: its decision.choice) and call review_attach_fix, explaining every changed hunk. When Verdict asks for your review skills, report them with review_skills_report; when it asks you to run one, put its findings into that review (into, skill) and call review_skill_done, which names the next one.'
      })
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
        const out = await (await tools()).callTool(String(params?.name), params?.arguments, { cwd: process.cwd() })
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
  void handle(msg).catch((e: Error) => error(msg.id ?? null, -32603, e.message))
})
