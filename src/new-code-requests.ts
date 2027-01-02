// What the frame asks about potential issues in new code: one search per pull request head, kept in storage. It reads the source at the
// head through the lookup of definitions (src/symbols.ts), and gives the second question a private copy of it to read.
import { lstat, mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { costTo } from './agent-session'
import { DATA_DIR } from './build.mjs'
import { cliArgs, CliProcess, findCli } from './director'
import { cliProblem } from './explainer'
import { isRepoPath } from './format'
import { unpack } from './handoff'
import { coded, codeOf, LANGUAGE_NAME, resolveLocale } from './i18n'
import { ALLOWED_TOOLS, DENIED_TOOLS } from './investigator'
import { fits, marksOn, NEW_CODE_SETTING, newCodeKey, type NewCodeMark } from './new-code'
import { type Ask, type Files, findMarks, isReadable, rulesFrom, STEPS } from './new-code-method'
import { behaviorIdentity, type CheckHunk, numbered, realPath } from './pr-digest'
import type { SymbolWhere } from './protocol'
import { shareRun, type SharedRun } from './shared-runs'
import type { Source } from './symbols'
import { isUsageLimit, usageLimit, usageLimitRetryIn } from './usage-limit'

const MODEL = 'claude-sonnet-5-5' // it was measured with this one, at low effort
/** Under the 120 s Orca gives a request. What was fetched until then is kept, so the next try is shorter. */
const MOST_MS = 115_000
/** The text that is read of one commit: as much as the store takes of one. */
const MOST_BYTES = 64 * 1024 * 1024
/** Longer than a copy is used: an older one is of a worker that ended without removing it. */
const LEFT_MS = 5 * 60_000

type Answer = { marks?: NewCodeMark[]; reason?: string; retryIn?: number }
type Deps = {
  tabWs(panel: string): Promise<{ path: string }>
  sourceOf(panel: string, where: SymbolWhere, options?: { follow?: (result: Promise<Source | 'limit' | 'fetch' | undefined>) => void; noLazy?: boolean; signal?: AbortSignal }): Promise<Source>
  shares(ledger: string | undefined, key: string): void
}

const COPIES = () => join(homedir(), DATA_DIR, 'new-code')
/** The folder of the copies, where it really is: a folder of this person, and no link to another place. */
async function copiesAt() {
  const root = join(await realpath(dirname(COPIES())), 'new-code')
  const info = await lstat(root)
  if (!info.isDirectory() || (process.getuid && info.uid !== process.getuid())) throw new Error(coded('cli.tempFile', { error: `${root} is a link, or not yours` }))
  return root
}
/** Removes the copies a worker left that ended in the middle of a search. */
async function sweepCopies() {
  if (!await lstat(COPIES()).catch(() => undefined)) return
  const root = await copiesAt()
  for (const name of await readdir(root)) {
    const path = join(root, name)
    if (/^copy-\w{6}$/.test(name) && Date.now() - ((await stat(path).catch(() => undefined))?.mtimeMs ?? Infinity) > LEFT_MS) await rm(path, { recursive: true, force: true })
  }
}
/** A folder only this person can open, with the files in it, for as long as `use` takes. */
export async function withCopy<T>(files: Files, use: (dir: string) => Promise<T>, signal: AbortSignal): Promise<T> {
  await mkdir(COPIES(), { recursive: true, mode: 0o700 })
  const dir = await mkdtemp(join(await copiesAt(), 'copy-'))
  try {
    for (const folder of new Set([...files.keys()].map((p) => dirname(join(dir, p))))) await mkdir(folder, { recursive: true })
    const all = [...files]
    for (let i = 0; i < all.length; i += 50) {
      signal.throwIfAborted()
      // All of them end before the folder is removed, also when one fails.
      const failed = (await Promise.allSettled(all.slice(i, i + 50).map(([path, text]) => writeFile(join(dir, path), text, { mode: 0o600 })))).find((x) => x.status === 'rejected')
      if (failed) throw failed.reason
    }
    return await use(dir)
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  }
}

const noSource = () => new Error(coded('newCode.noSource'))
/** The text files of the head, from this machine's clone or the one commit Verdict fetches. */
async function headFiles({ sourceOf }: Deps, panel: string, where: SymbolWhere, signal: AbortSignal): Promise<Files> {
  let fetched: Promise<Source | 'limit' | 'fetch' | undefined> | undefined
  const near = await sourceOf(panel, where, { follow: (result) => { fetched = result; result.catch(() => {}) }, noLazy: true, signal })
  const source = fetched ? await fetched : near
  signal.throwIfAborted()
  if (typeof source !== 'object') throw noSource()
  const paths = (await source.tree(signal)).filter((p) => isReadable(p) && isRepoPath(p)).sort()
  const files = new Map<string, string>()
  let size = 0
  for (let i = 0; i < paths.length; i += 500) {
    const some = paths.slice(i, i + 500)
    for (const [k, text] of (await source.read(some, signal)).entries()) {
      if (typeof text !== 'string' || (size += text.length) > MOST_BYTES) throw noSource()
      files.set(some[k]!, text)
    }
  }
  return files
}

const isHunk = (h: CheckHunk) => !!h && typeof h.hunk === 'string' && typeof h.header === 'string' && Array.isArray(h.lines) &&
  h.lines.every((l) => Array.isArray(l) && ['+', '-', ' '].includes(l[0]) && typeof l[1] === 'string')

/** `claude`: one question to the CLI, or why there is none. */
export function newCodeRequests(orca: OrcaWorkerApi, deps: Deps, life: AbortSignal, claude = askClaude) {
  const runs = new Map<string, SharedRun<Answer, { panel: string; checkout: string }>>()
  /** The first answer of a search that a usage limit ended at its second question: the next one goes on from there. */
  const firsts = new Map<string, unknown>()
  const stop = () => { for (const { controller } of runs.values()) controller.abort() }
  life.addEventListener('abort', stop, { once: true })
  orca.settings.onDidChange(({ key }) => void (key === NEW_CODE_SETTING && (firsts.clear(), stop())))
  const sweep = () => void sweepCopies().catch((e: unknown) => orca.log(`new code: copies not removed: ${String(e)}`))
  sweep()
  const again = setTimeout(sweep, LEFT_MS) // those that were younger
  life.addEventListener('abort', () => clearTimeout(again), { once: true })
  const enabled = async () => await orca.settings.get(NEW_CODE_SETTING).catch(() => undefined) === true

  orca.panels.handle('explain.newCode', async (input, { panel, signal }) => {
    const { url, head, base, title, locale, hunks, docs, cost } = unpack(input, panel.id, 'explain.newCode')
    const pr = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)$/.exec(url)
    if (!pr || ![head, base].every((sha) => /^[0-9a-f]{40}$/i.test(sha)) || typeof title !== 'string' || !Array.isArray(hunks) || !hunks.length || !hunks.every(isHunk) || !fits(hunks) || !Array.isArray(docs)) return {}
    const identity = behaviorIdentity(url, `${head} ${base}`, hunks)
    return shareRun(runs, identity, {
      signal, enabled, from: () => deps.tabWs(panel.id).then(({ path }) => path ? { panel: panel.id, checkout: path } : undefined, () => undefined),
      work: async (tab, active): Promise<Answer> => {
        const key = await newCodeKey(identity)
        const lineAt = (path: string, line: number) => hunks.filter((h) => realPath(h.hunk.replace(/#\d+$/, '')) === path).flatMap(numbered).find(([mark, , , n]) => mark === '+' && n === line)?.[1]
        const stored = await orca.storage.get(key).catch(() => null)
        if (Array.isArray(stored)) return deps.shares(cost, key), { marks: marksOn(stored, lineAt) }
        const limit = () => { const reason = usageLimit('claude'); return reason && { reason, retryIn: usageLimitRetryIn('claude') } }
        const reached = limit()
        if (reached) return reached
        const until = AbortSignal.any([active, AbortSignal.timeout(MOST_MS)])
        const late = new Promise<never>((_, reject) => until.addEventListener('abort', () => reject(new Error(coded('newCode.late'))), { once: true }))
        late.catch(() => {}) // also when nothing waits for it yet
        let first = firsts.get(key)
        firsts.delete(key)
        try {
          const path = await orca.settings.get('directorCliPath').catch(() => undefined)
          const ask = await claude(typeof path === 'string' ? path.trim() : '', { title, checkout: tab.checkout, signal: until, onUsage: costTo(orca, cost, 'explain') })
          const github = { owner: pr[1]!, repo: pr[2]!, number: Number(pr[3]) }
          const search = async () => {
            const [files, old] = await Promise.all([headFiles(deps, tab.panel, { ref: head, github }, until), deps.sourceOf(tab.panel, { ref: base, github }, { signal: until })])
            const rules = await rulesFrom(await old.tree(until), async (file) => {
              const [text] = await old.read([file], until)
              if (typeof text !== 'string') throw noSource()
              return text
            }, [...new Set(hunks.map((h) => realPath(h.hunk.replace(/#\d+$/, ''))))])
            return findMarks({ title, hunks, docs, rules, files, signal: until, language: LANGUAGE_NAME[resolveLocale(locale)], ask: async (question) => {
              if (until.aborted || !await enabled()) throw new Error('stopped')
              if (question.reads) return withCopy(files, (cwd) => ask(question, cwd), until)
              return first ??= await withCopy(new Map(), (cwd) => ask(question, cwd), until) // an empty folder, as it was measured
            } })
          }
          const marks = await Promise.race([search(), late])
          if (active.aborted) return {}
          await orca.storage.set(key, marks).then(() => deps.shares(cost, key), () => {})
          return { marks }
        } catch (e) {
          if (active.aborted) return {}
          const reason = (e as Error).message
          orca.log(`new code not checked: ${reason}`)
          if (isUsageLimit(reason) && first) firsts.set(key, first)
          return isUsageLimit(reason) ? { reason, retryIn: usageLimitRetryIn('claude') } : { reason: coded('newCode.failed', { why: codeOf(reason) ? reason : coded('newCode.noAnswer') }) }
        }
      }
    })
  })
}

type Claude = (path: string, o: { title: string; checkout: string; signal: AbortSignal; onUsage: ReturnType<typeof costTo> }) => Promise<(question: Parameters<Ask>[0], cwd: string) => Promise<unknown>>
/** The `claude` CLI of this machine: in `cwd`, without tools, or, for a question that reads, with its file tools there alone. */
const askClaude: Claude = async (path, { title, checkout, signal, onUsage }) => {
  const cli = await findCli(path, undefined, 'claude', checkout)
  if (!cli) throw new Error(coded('cli.notFound', { agent: 'claude', where: path || 'PATH, ~/.local/bin, /opt/homebrew/bin' }))
  return ({ system, schema, turn, reads }, cwd) => new Promise((done, fail) => {
    if (signal.aborted) return fail(new Error('stopped'))
    // Nothing the repository or this computer has set up joins in, and the file tools stay in the copy. A CLI without these flags says so and ends.
    const args = [...cliArgs(MODEL, 'low', { title, findings: [] }, { system, schema }), '--restricted', '--safe-mode', '--settings', JSON.stringify({ claudeMdExcludes: ['**'], autoMemoryEnabled: false }),
      '--disallowedTools', 'mcp__*', ...(reads ? [...DENIED_TOOLS, 'Bash', 'WebFetch', 'WebSearch'] : [])]
    if (reads) args.splice(args.indexOf('--tools'), 2, '--tools', 'Read,Grep,Glob', '--allowedTools', ...ALLOWED_TOOLS.filter((tool) => /^(Read|Grep|Glob)\(/.test(tool)),
      '--permission-mode', 'dontAsk', '--permission-prompts', 'none', '--max-turns', String(STEPS + 8))
    const process = new CliProcess([cli], args, () => {}, { checkout, cwd })
    const stop = () => process.kill()
    signal.addEventListener('abort', stop, { once: true })
    process.send(turn, (r) => {
      signal.removeEventListener('abort', stop)
      process.close()
      if (r.error) fail(new Error(cliProblem(r.error, cli)))
      else done(r.raw)
    }, undefined, undefined, false, onUsage)
  })
}
