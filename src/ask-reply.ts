// Answers to the inline box's 질문, by question id: the agent writes one with the MCP tool review_reply, the
// editor takes it through the worker (ask.replies) and shows it under the selected lines. A plugin cannot
// read a session's output, so the answer comes back through a file, one per question, per machine.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export type Reply = { text: string; at: string }
export const ASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
export const repliesDir = (home: string) => join(home, '.verdict', 'replies')

export async function writeReply(home: string, id: string, reply: Reply): Promise<void> {
  if (!ASK_ID_RE.test(id)) throw new Error('id: letters, digits, "-" and "_" only (max 80)')
  const dir = repliesDir(home)
  await mkdir(dir, { recursive: true })
  const tmp = join(dir, `${id}.json.tmp`)
  await writeFile(tmp, JSON.stringify(reply))
  await rename(tmp, join(dir, `${id}.json`))
}

// shortcut: a reply nobody takes (card or tab closed first) stays in ~/.verdict/replies; add an age sweep if it piles up.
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
