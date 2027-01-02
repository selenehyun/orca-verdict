// Generated from mcp/server.ts by esbuild (scripts/build-mcp.sh). Do not edit.

// mcp/server.ts
import { MCP_NAME } from "../src/build.mjs";
import { createInterface } from "node:readline";
import { stat as stat2 } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

// src/ask-reply.ts
import { DATA_DIR } from "../src/build.mjs";
import { lstat, mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
var ASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
var PUT_MS = 1e3;
async function whileOpen(put) {
  for (const end = performance.now() + PUT_MS; ; ) {
    try {
      return await put();
    } catch (e) {
      if (!["EPERM", "EACCES", "EBUSY"].includes(e.code ?? "") || performance.now() > end) throw e;
      await new Promise((r) => setTimeout(r, 5 + Math.random() * 20));
    }
  }
}
async function writeAtomic(file, text) {
  const tmp = join(dirname(file), `.${basename(file)}.${randomUUID()}.tmp`);
  await writeFile(tmp, text, { flag: "wx", mode: 384 }).then(() => whileOpen(() => rename(tmp, file))).catch(async (e) => {
    await rm(tmp, { force: true });
    throw e;
  });
}
var sessionsDir = (home) => join(home, DATA_DIR, "sessions");
async function recordSession(home, sessionId, tools2) {
  if (!ASK_ID_RE.test(sessionId)) return;
  await mkdir(sessionsDir(home), { recursive: true });
  const file = join(sessionsDir(home), `${sessionId}.json`);
  await writeAtomic(file, JSON.stringify({ tools: tools2 }));
}

// mcp/server.ts
var agentId;
var TOOLS_URL = new URL("./tools.mjs", import.meta.url);
var loaded;
var tries = 0;
async function tools() {
  const mtime = (await stat2(fileURLToPath(TOOLS_URL))).mtimeMs;
  if (loaded?.mtime !== mtime) {
    const now = loaded = { mtime, mod: import(`${TOOLS_URL.href}?v=${mtime}-${tries++}`) };
    now.mod.catch(() => loaded === now && (loaded = void 0));
  }
  return loaded.mod;
}
var VERSION = "0.22.0";
var send = (msg) => void process.stdout.write(JSON.stringify(msg) + "\n");
var reply = (id, result) => send({ jsonrpc: "2.0", id, result });
var error = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });
async function handle(msg) {
  const { id, method, params } = msg;
  if (id === void 0 || id === null) return;
  switch (method) {
    case "initialize": {
      const name = params?.clientInfo?.name;
      agentId = name === "claude-code" ? "claude" : name === "codex-mcp-client" ? "codex" : void 0;
      return reply(id, {
        protocolVersion: typeof params?.protocolVersion === "string" ? params.protocolVersion : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: MCP_NAME, version: VERSION },
        // Short on purpose: every session pays for these; the full guide is the review_guide tool.
        instructions: "Verdict is a code review inbox in Orca: you write findings on a diff, the person decides on each in Orca, you answer and fix. Call review_guide before your first Verdict step, even when a prompt names another tool, and again when its text is no longer in your context. Order: review_get_ledger, then review_create or review_import, tell the person to open it in Orca, poll review_get_decisions and review_get_explain_requests, and once submitted fix accepted findings and call review_attach_fix. When a Verdict prompt names a tool, call that tool. For a REVIEW.md: review_guide topic init-review-md."
      });
    }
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
        const ctx = { cwd: process.cwd(), agentId };
        const out = await (await tools()).callTool(String(params?.name), params?.arguments, ctx);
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
  if (typeof msg !== "object" || msg === null || Array.isArray(msg)) return error(null, -32600, "invalid request");
  void handle(msg).catch((e) => error(msg.id ?? null, -32603, e.message));
});
