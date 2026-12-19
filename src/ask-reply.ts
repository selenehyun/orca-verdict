// Answers to the inline box's 질문, by question id: the agent writes one with the MCP tool review_reply, the
// editor takes it through the worker (ask.replies) and shows it under the selected lines. A plugin cannot
// read a session's output, so the answer comes back through a file, one per question, per machine.
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export type Reply = { text: string; at: string }
export const ASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
export const repliesDir = (home: string) => join(home, '.verdict', 'replies')

/** A tmp file of its own, renamed over `file`: two writers of one id never move each other's half-written file. */
async function writeAtomic(file: string, text: string) {
  const tmp = `${file}.${randomUUID()}.tmp`
  await writeFile(tmp, text, { flag: 'wx' })
    .then(() => rename(tmp, file))
    .catch(async (e: unknown) => {
      await rm(tmp, { force: true })
      throw e
    })
}

export async function writeReply(home: string, id: string, reply: Reply): Promise<void> {
  if (!ASK_ID_RE.test(id)) throw new Error('id: letters, digits, "-" and "_" only (max 80)')
  const dir = repliesDir(home)
  await mkdir(dir, { recursive: true })
  await writeAtomic(join(dir, `${id}.json`), JSON.stringify(reply))
}

/** The replies that arrived for `ids` (others are not touched); each is removed once taken. */
export async function takeReplies(home: string, ids: string[]): Promise<Record<string, Reply>> {
  const out: Record<string, Reply> = {}
  for (const id of ids.filter((x) => ASK_ID_RE.test(x))) {
    const file = join(repliesDir(home), `${id}.json`)
    const raw = await readFile(file, 'utf8').catch(() => undefined)
    if (raw === undefined) continue
    try {
      const r = JSON.parse(raw) as Reply
      if (typeof r.text === 'string') out[id] = { text: r.text, at: String(r.at ?? '') }
    } catch {
      continue // half-written by hand: left for the next look
    }
    await rm(file, { force: true })
  }
  return out
}

/** Replies nobody took (card or tab closed first) and session records older than `maxAgeMs` go. */
export async function sweep(home: string, now = Date.now(), maxAgeMs = 24 * 3600_000): Promise<number> {
  let n = 0
  for (const [dir, age] of [[repliesDir(home), maxAgeMs], [sessionsDir(home), 30 * maxAgeMs]] as const)
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      const file = join(dir, name)
      const st = await stat(file).catch(() => undefined)
      if (st?.isFile() && now - st.mtimeMs > age) await rm(file, { force: true }).then(() => n++)
    }
  return n
}

// Which Verdict tools each agent session's MCP server listed (by its session id). A server started before
// review_reply existed never writes one, so its session cannot answer in place until it is restarted.
export const sessionsDir = (home: string) => join(home, '.verdict', 'sessions')
export async function recordSession(home: string, sessionId: string, tools: string[]): Promise<void> {
  if (!ASK_ID_RE.test(sessionId)) return
  await mkdir(sessionsDir(home), { recursive: true })
  const file = join(sessionsDir(home), `${sessionId}.json`)
  await writeAtomic(file, JSON.stringify({ tools }))
}
/** Whether that session's MCP server said it has review_reply; undefined when it never recorded (a server
 *  from before records existed, or a session id that changed since, e.g. after /clear): probably stale. */
export async function sessionHasReply(home: string, sessionId: string): Promise<boolean | undefined> {
  if (!ASK_ID_RE.test(sessionId)) return undefined
  const raw = await readFile(join(sessionsDir(home), `${sessionId}.json`), 'utf8').catch(() => undefined)
  if (raw === undefined) return undefined
  try {
    const tools = (JSON.parse(raw) as { tools?: unknown }).tools
    return Array.isArray(tools) && tools.includes('review_reply')
  } catch {
    return undefined
  }
}
