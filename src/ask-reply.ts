// Answers to the inline box's 질문, by question id: the agent writes one with the MCP tool review_reply, the
// editor takes it through the worker (ask.replies) and shows it under the selected lines. A plugin cannot
// read a session's output, so the answer comes back through a file, one per question, per machine.
import type { AnswerAgentId, Step } from './format'
import { DATA_DIR } from './build.mjs'
import { lstat, mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export type ChangeProposal = { changes: string[]; commit: boolean; push: boolean }
export function changeProposal(value: unknown): ChangeProposal | undefined {
  if (!value || typeof value !== 'object') return
  const { changes, commit, push } = value as Partial<ChangeProposal>
  if (!Array.isArray(changes) || !changes.length || changes.length > 6 ||
      !changes.every((line) => typeof line === 'string' && line.trim() && line.length <= 300 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{DI}]/u.test(line)) ||
      typeof commit !== 'boolean' || typeof push !== 'boolean' || (push && !commit)) return
  return { changes, commit, push }
}
/** The GitHub reply an agent suggests with its answer: '' for none, undefined when it is not one. No control characters,
 *  and none a person cannot see in the box before posting it, except the joiners and the emoji selector that writing needs,
 *  at most two in a row: more would hide text. */
export function suggestedReply(value: unknown): string | undefined {
  if (value === undefined) return ''
  if (typeof value !== 'string') return
  const text = value.replace(/\r\n?/g, '\n').trim()
  return text.length > 1000 || /[^\P{Cc}\n\t]|(?![\u200c\u200d\ufe0f])[\p{Cf}\p{Zl}\p{Zp}\p{DI}]|[\u200c\u200d\ufe0f]{3}/u.test(text) ? undefined : text
}
/** The suggested reply at the very end of an answer, in a fenced github-reply block, and the answer without it: how a session
 *  whose MCP server is from before `githubReply` sends one. Undefined for anything else, which stays in the answer. */
function replyBlock(answer: string) {
  const last = [...answer.matchAll(/^ {0,3}(`{3,})([^`\n]*)\n([\s\S]*?\n)?? {0,3}\1`*[ \t]*$/gm)].at(-1)
  if (last?.[2]!.trim() !== 'github-reply' || answer.slice(last.index + last[0].length).trim()) return
  const text = answer.slice(0, last.index).trimEnd()
  const githubReply = suggestedReply(last[3])
  return text && githubReply ? { text, githubReply } : undefined
}
export type Reply<T = Step[]> = { text: string; at: string; agentId?: AnswerAgentId; steps?: T; proposal?: ChangeProposal; githubReply?: string }
export const ASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
export const changeContextFile = (home: string, id: string) =>
  /^work-[a-f0-9-]{36}$/.test(id) ? join(repliesDir(home), `${id}.context.json`) : undefined
export const repliesDir = (home: string) => join(home, DATA_DIR, 'replies')

/** How long a last rename is tried again. Under LOCK_STALE_MS, or a waiter takes the holder for a crashed one. */
const PUT_MS = 1000
/** A last rename over a file, again for a short time while another program (a virus scanner on Windows) has that file open. `put` looks again itself at what must still hold. */
async function whileOpen<T>(put: () => Promise<T>): Promise<T> {
  for (const end = performance.now() + PUT_MS; ; ) {
    try {
      return await put()
    } catch (e) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes((e as { code?: string }).code ?? '') || performance.now() > end) throw e
      await new Promise((r) => setTimeout(r, 5 + Math.random() * 20))
    }
  }
}

// Here, not in ledger-io: the MCP server's entry imports this file and stays free of the rest.
/** A tmp file of its own, renamed over `file`: a reader never sees half a file, two writers never move each other's
 *  half-written one, and a link put at `file` is replaced, not followed. For the owner only: most of these files hold code.
 *  Not for a file that more than one process changes: that is writeOver. */
export async function writeAtomic(file: string, text: string): Promise<void> {
  const tmp = join(dirname(file), `.${basename(file)}.${randomUUID()}.tmp`)
  await writeFile(tmp, text, { flag: 'wx', mode: 0o600 })
    .then(() => whileOpen(() => rename(tmp, file)))
    .catch(async (e: unknown) => {
      await rm(tmp, { force: true })
      throw e
    })
}

/** A waiter removes a lock it has seen unchanged for this long. */
const LOCK_STALE_MS = 2000
/** How long one save waits for the lock in all. */
const LOCK_WAIT_MS = 5000
/** How often a change is made again on a file that keeps changing: each time another writer got through, so this is about how many may save at once. */
export const SAVE_TRIES = 20
/** The file system's words for a lock that is taken. Windows says EPERM or EACCES, also while a scanner has the folder open. */
const TAKEN = new Set(['ENOTEMPTY', 'EEXIST', 'EPERM', 'EACCES', 'EBUSY'])

/** Puts `text` in place of what the caller read from `file` (`was`; undefined: there was no file), so that no change of another
 *  process is lost. 'moved': the file holds something else by now. 'held': the lock stayed taken. Either way nothing is written.
 *
 *  The lock is the folder `.<name>.lock`, and it is taken while a file is in it: the holder's new text, under a name of its own.
 *  The folder is made elsewhere and renamed into place, which fails while the lock is taken. The rename of the text over `file`
 *  saves and unlocks in one step.
 *  A crashed holder: whoever sees the same lock for LOCK_STALE_MS removes that text by its name. No clock or process id decides
 *  whether this is safe. A holder that was only slow (a sleeping laptop) finds its text gone, so its rename fails and it writes
 *  nothing; a second waiter finds that name gone too, and never removes the next holder's lock, which has another name.
 *  Limit: it holds between Verdict's own writers. Another program (Orca saving the tab, an MCP server from before the lock) can
 *  still write in the few ms between the last look and the rename, and is overwritten. */
export async function writeOver(file: string, was: string | undefined, text: string): Promise<'saved' | 'moved' | 'held'> {
  const own = randomUUID()
  const lock = join(dirname(file), `.${basename(file)}.lock`)
  const made = join(dirname(file), `.${basename(file)}.${own}.tmp`)
  try {
    await mkdir(made, { mode: 0o700 })
    await writeFile(join(made, own), text, { flag: 'wx', mode: 0o600 })
    if (!(await takeLock(made, lock))) return 'held'
    return await whileOpen(async () => {
      const now = await readFile(file, 'utf8').catch((e: { code?: string }) => (e.code === 'ENOENT' ? undefined : Promise.reject(e)))
      if (now !== was) return 'moved'
      return rename(join(lock, own), file).then(() => 'saved' as const, (e: { code?: string }) => (e.code === 'ENOENT' ? 'moved' : Promise.reject(e)))
    })
  } finally {
    // By its own name, and the folder only when empty (rmdir): never another holder's lock. A failure here does not undo a save.
    await rm(made, { recursive: true, force: true }).catch(() => undefined)
    await rm(join(lock, own), { force: true }).catch(() => undefined)
    await rmdir(lock).catch(() => undefined)
  }
}
async function takeLock(made: string, lock: string): Promise<boolean> {
  let holder: string | undefined
  let since = performance.now()
  for (const end = since + LOCK_WAIT_MS; ; ) {
    if (await rename(made, lock).then(() => true, (e: { code?: string }) => (TAKEN.has(e.code ?? '') ? false : Promise.reject(e)))) return true
    const now = performance.now()
    if (now > end) return false
    // Never through a link put in its place.
    const [name] = await lstat(lock).then((s) => (s.isDirectory() ? readdir(lock) : [])).catch(() => [])
    if (!name) await rmdir(lock).catch(() => undefined) // free: Windows does not rename over an empty folder either
    else if (name !== holder) (holder = name), (since = now)
    else if (now - since > LOCK_STALE_MS) await rm(join(lock, name), { force: true }).catch(() => undefined)
    await new Promise((r) => setTimeout(r, 5 + Math.random() * 20))
  }
}

export async function writeReply(home: string, id: string, reply: Reply): Promise<void> {
  if (!ASK_ID_RE.test(id)) throw new Error('id: letters, digits, "-" and "_" only (max 80)')
  const dir = repliesDir(home)
  await mkdir(dir, { recursive: true })
  await writeAtomic(join(dir, `${id}.json`), JSON.stringify(reply))
}

/** The replies that arrived for `ids`, in order, up to ~700 kB of answer (Orca's replies stop at 1 MiB): the frame
 *  stops asking for an id once it has its answer, so the rest come on the next look. Files are left for `sweep`,
 *  never removed here: the frame may never receive this answer (a closed tab, a refused reply).
 *  `suggest`: the ids whose question asked for a GitHub reply. */
export async function takeReplies(home: string, ids: string[], suggest: string[] = []): Promise<Record<string, Reply<unknown>>> {
  const out: Record<string, Reply<unknown>> = {}
  let budget = 700_000
  for (const id of ids.filter((x) => ASK_ID_RE.test(x))) {
    const raw = await readFile(join(repliesDir(home), `${id}.json`), 'utf8').catch(() => undefined)
    if (raw === undefined) continue
    try {
      const r = JSON.parse(raw) as Reply
      if (typeof r.text !== 'string') continue
      const size = new TextEncoder().encode(raw).length
      if (size > budget) continue // the next look, once the frame has the ones before
      budget -= size
      const agentId = r.agentId === 'claude' || r.agentId === 'codex' ? r.agentId : undefined
      const proposal = changeProposal(r.proposal)
      const { text, githubReply } = (r.githubReply === undefined && suggest.includes(id) && replyBlock(r.text)) || { text: r.text, githubReply: suggestedReply(r.githubReply) }
      out[id] = { ...(proposal ? { proposal } : {}), ...(githubReply ? { githubReply } : {}), text, ...(agentId ? { agentId } : {}), at: String(r.at ?? ''), ...(Array.isArray(r.steps) ? { steps: r.steps } : {}) }
    } catch {
      continue // half-written by hand: left for the next look
    }
  }
  return out
}

/** What was decided, written or started in Verdict on this machine (decisions.ts ownMarks, sessionMarks): an empty file for each, named by
 *  its hash, so nothing of the text is kept and no writer waits for another. Outside every checkout: no file that comes with a branch adds one. */
export const ownDir = (home: string) => join(home, DATA_DIR, 'own')
const markName = (mark: string) => createHash('sha256').update(mark).digest('hex')
export async function rememberOwn(home: string, marks: string[]): Promise<void> {
  if (!marks.length) return
  await mkdir(ownDir(home), { recursive: true, mode: 0o700 })
  for (const mark of marks) await writeFile(join(ownDir(home), markName(mark)), '', { mode: 0o600 })
}
/** Whether a mark was remembered here. A folder that is missing or cannot be read knows none. */
export async function knownOwn(home: string): Promise<(mark: string) => boolean> {
  const names = new Set(await readdir(ownDir(home)).catch(() => []))
  return (mark) => names.has(markName(mark))
}

/** The director's traces (directorTrace), outside every checkout. */
export const tracesDir = (home: string) => join(home, DATA_DIR, 'traces')
/** A trace as directorTrace names it, or one writeAtomic never finished. */
const TRACE = /^\.?director-.+-[0-9a-f]{8}-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.json(\.[0-9a-f-]{36}\.tmp)?$/
/** Replies (taken or not: takeReplies leaves them), session records and traces older than `maxAgeMs` go. A proposal and an
 *  approved edit's result are replies: they last as long as the proposal can be approved (gh-worker.ts CHANGE_KEPT_MS).
 *  What was decided here (ownDir) is kept for a year. There and in the traces folder only Verdict's own files, and none when the folder is a link. */
export async function sweep(home: string, now = Date.now(), maxAgeMs = 30 * 24 * 3600_000): Promise<number> {
  let n = 0
  const folder = (dir: string) => lstat(dir).then((s) => s.isDirectory(), () => false)
  for (const [dir, names, age = maxAgeMs] of [[repliesDir(home)], [sessionsDir(home)], [tracesDir(home), TRACE], [ownDir(home), /^[0-9a-f]{64}$/, 365 * 24 * 3600_000]] as [string, RegExp?, number?][]) {
    if (names && !(await folder(dir))) continue
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      if (names && !names.test(name)) continue
      const file = join(dir, name)
      const st = await stat(file).catch(() => undefined)
      if (st?.isFile() && now - st.mtimeMs > age) await rm(file, { force: true }).then(() => n++)
    }
  }
  return n
}

// Which Verdict tools each agent session's MCP server listed (by its session id). A server started before
// review_reply existed never writes one, so its session cannot answer in place until it is restarted.
export const sessionsDir = (home: string) => join(home, DATA_DIR, 'sessions')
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
