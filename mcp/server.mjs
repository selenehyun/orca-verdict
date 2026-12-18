// Generated from mcp/server.ts by esbuild (scripts/build-mcp.sh). Do not edit.

// mcp/server.ts
import { createInterface } from "node:readline";
import { stat as stat2 } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

// src/ask-reply.ts
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
var ASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
var sessionsDir = (home) => join(home, ".verdict", "sessions");
async function recordSession(home, sessionId, tools2) {
  if (!ASK_ID_RE.test(sessionId)) return;
  await mkdir(sessionsDir(home), { recursive: true });
  const file = join(sessionsDir(home), `${sessionId}.json`);
  await writeFile(`${file}.tmp`, JSON.stringify({ tools: tools2 }));
  await rename(`${file}.tmp`, file);
}

// mcp/server.ts
var TOOLS_URL = new URL("./tools.mjs", import.meta.url);
var loaded;
async function tools() {
  const mtime = (await stat2(fileURLToPath(TOOLS_URL))).mtimeMs;
  if (loaded?.mtime !== mtime) loaded = { mtime, mod: import(`${TOOLS_URL.href}?v=${mtime}`) };
  return loaded.mod;
}
var VERSION = "0.3.0";
var send = (msg) => void process.stdout.write(JSON.stringify(msg) + "\n");
var reply = (id, result) => send({ jsonrpc: "2.0", id, result });
var error = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });
async function handle(msg) {
  const { id, method, params } = msg;
  if (id === void 0 || id === null) return;
  switch (method) {
    case "initialize":
      return reply(id, {
        protocolVersion: typeof params?.protocolVersion === "string" ? params.protocolVersion : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "verdict", version: VERSION },
        instructions: 'Code review inbox. Call review_get_ledger first (what the person already decided on this branch), then review_create a review (each finding with its basis, reach and the flagged line verbatim in quote, written as consequence title / background / message / consequence / suggestion, plus a one-sentence claim step), or review_import a self-review or code-review report; tell the human to open it in Orca, then poll review_get_decisions and review_get_explain_requests: classify each of comments[] as a question (answer it with review_answer) or an instruction/note (apply it when fixing; reply only if handedOver), answer explain requests with review_add_explain_steps (code steps and traces with snippets copied from the real files), and once status is "submitted" fix accepted findings (a decide finding: its decision.choice) and call review_attach_fix, explaining every changed hunk. When Verdict asks for your review skills, report them with review_skills_report; when it asks you to run one, put its findings into that review (into, skill) and call review_skill_done, which names the next one.'
      });
    case "ping":
      return reply(id, {});
    case "tools/list": {
      const list = (await tools()).TOOLS;
      const sid = process.env.CLAUDE_CODE_SESSION_ID;
      if (sid) await recordSession(homedir(), sid, list.map((x) => x.name)).catch(() => null);
      return reply(id, { tools: list });
    }
    case "tools/call":
      try {
        const out = await (await tools()).callTool(String(params?.name), params?.arguments, { cwd: process.cwd() });
        return reply(id, { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out });
      } catch (e) {
        const message = e?.name === "ToolError" ? e.message : `internal error: ${e.message}`;
        return reply(id, { content: [{ type: "text", text: message }], isError: true });
      }
    default:
      return error(id, -32601, `method not found: ${method}`);
  }
}
createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return error(null, -32700, "parse error");
  }
  void handle(msg).catch((e) => error(msg.id ?? null, -32603, e.message));
});
