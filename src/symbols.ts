import { npmDeclarations, npmRemoteOwners } from './npm-type-project'
import { npmTypesCache } from './npm-types'
import { NPM_TYPES_KEY, npmTypesEnabled } from './npm-types-setting'
// Go to definition, usages and the type in a hover: starts the TypeScript service (src/symbols-thread.mjs, in a process of its own) on the first search,
// answers its reads from the reviewed commit through git or GitHub, and lets it go when nobody searches. Results come from what the code
// means; `git grep` only says which files to look at.
import { fork, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import type { OrcaWorkerApi } from 'orca/worker'
import { showsThese } from './form-spans'
import { fileStatus, isRepoSlug, isTreePath, parseReview, type Hunk, type Review } from './format'
import { partsOf } from './gh-model'
import { PACKAGE_JSON } from './changed-packages.mjs'
import { execProgram, findPrograms, gitTop, isSafeRef, pathOr, run, usable } from './git'
import { fileAt, githubAccount, githubCom, ghExec, GhError, GitHub, mergeBaseOf, viewerNow, type PrRef } from './github'
import { coded } from './i18n'
import { objectStores, storeEnv, type FetchResult, type ObjectStore } from './symbol-objects'
import { sharedServerRelease } from './shared-server-release'
import { sharedTypeScript } from './shared-tsserver'
import type { NpmTypeCause, SymbolAnswer, SymbolChange, SymbolRows, SymbolSpot, SymbolWhere } from './protocol'

/** Typical 300 to 800 MB, and up to 2 GB in the one with the larger heap: given back once nobody has searched for this long. */
const IDLE_MS = 5 * 60_000
const CODE = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs']
/** How long the thread may be silent on one search, and after it was told to stop: it hears nothing while TypeScript computes,
 *  and the reviewed code can make that endless (the patterns of its tsconfig). */
const SILENT_MS = 30_000
const STOP_MS = 3000
/** What has to be free on the machine before a search gets the larger heap: more than twice what that adds. */
const SPARE = 3 * 1024 ** 3
/** Without a clone every file is a GitHub request: what one search may read there, and what of it the review's own files leave
 *  for the types they use. */
const MAX_REMOTE_FILES = 80
const KEEP_REMOTE_FILES = 20
/** What a pointer that rests on a name may read there: this much each time, and this much in all for one commit. */
const HOVER_REMOTE_FILES = 20
const HOVER_REMOTE_TOTAL = 200
/** The most text of both sides together that is compared for its form. */
const MAX_FORM_TEXT = 1_500_000
/** How many files a search may still ask GitHub for; `out`: it wanted more. */
export type Room = { left: number; out?: true }

/** What the thread reads for one side of one review. */
export type Source = {
  key: string
  /** The same for each edit of uncommitted lines. */
  commit: string
  /** The commit it is, whole: none when the review has lines no commit has. */
  sha?: string
  gitRoot?: string
  gitAlternate?: string
  disk?: string
  /** The tab's checkout, also where the commit is read from GitHub: no program of it is run. */
  top?: string
  scope?: 'pr'
  storePath?: string
  /** Every path of it; one that is no file of its own (a link, a submodule) ends in `/`. */
  tree(signal?: AbortSignal, complete?: true): Promise<string[]>
  /** Null: there is no room to read it. */
  read(paths: string[], signal?: AbortSignal, room?: Room): Promise<(string | null | undefined)[]>
  /** `within`: false for the files of other kinds than are read. */
  grep(names: string[], within: string | string[] | false | undefined, signal?: AbortSignal, room?: Room): Promise<string[]>
}
type Deps = { tabWs(panel: string, tell?: boolean): Promise<{ path: string }>; tabText(panel: string): Promise<string>; workspaces?(): Promise<string[]> }

/** What git printed, as bytes: `cat-file --batch` counts in them. */
type Bytes = Uint8Array & { toString(encoding: 'utf8', from?: number, to?: number): string }
const git = (cwd: string, args: string[], signal?: AbortSignal, stdin?: string, ok = [0], store?: ObjectStore, noLazy = false) =>
  new Promise<Bytes>((resolve, reject) =>
    execProgram('git', ['-C', cwd, ...args], { maxBuffer: 128 * 1024 * 1024, encoding: 'buffer', signal, ...(store ? { env: storeEnv(store.alternate, store.avoid), avoid: store.avoid ? [store.avoid] : [] } : noLazy ? { env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } } : {}) }, (error, out, stderr) => {
      if ((store || noLazy) && args[0] === 'grep' && stderr.length) reject(new Error(`git grep failed: ${stderr.toString()}`))
      else if (error && !ok.includes((error as { code?: unknown }).code as number)) reject(new Error(args[0] === 'config' ? 'git config failed' : `git ${args[0]} failed: ${error.message}`))
      else resolve(out as unknown as Bytes)
    }, stdin)
  )

/** `git cat-file --batch`: one process for a level of imports, however many files. */
async function blobs(cwd: string, sha: string, paths: string[], signal?: AbortSignal, store?: ObjectStore, noLazy = false): Promise<(string | null | undefined)[]> {
  const asked = paths.filter((p) => !p.includes('\n'))
  const out = await git(cwd, ['cat-file', '--batch'], signal, asked.map((p) => `${sha}:${p}\n`).join(''), [0], store, noLazy)
  const found = new Map<string, string | null>()
  let at = 0
  for (const path of asked) {
    const end = out.indexOf(10, at)
    if (end < 0) break
    const size = / (blob|tree|commit|tag) (\d+)$/.exec(out.toString('utf8', at, end))
    at = end + 1
    if (!size) continue
    if (size[1] === 'blob') found.set(path, out.toString('utf8', at, at + Number(size[2])))
    at += Number(size[2]) + 1
  }
  if (store || noLazy) {
    const missing = asked.filter((p) => !found.has(p))
    if (missing.length) {
      const tracked = await git(cwd, ['ls-tree', '-r', '-z', '--name-only', sha, '--', ...missing.map((p) => `:(literal)${p}`)], signal, undefined, [0], store, noLazy)
      const paths = tracked.toString('utf8').split('\0').filter(Boolean)
      if (store && paths.length) throw new Error(coded('git.notFile', { path: paths[0] }))
      for (const path of paths) found.set(path, null)
    }
  }
  return paths.map((p) => found.get(p))
}

function fromGit(top: string, sha: string, store?: ObjectStore, noLazy = false): Source {
  return {
    key: JSON.stringify([top, sha, noLazy]),
    commit: JSON.stringify([top, sha]),
    sha,
    gitRoot: top,
    gitAlternate: store?.alternate,
    disk: store ? store.disk : top,
    tree: async (signal) => (await git(top, ['ls-tree', '-r', '-z', '--full-tree', sha], signal, undefined, [0], store, noLazy)).toString('utf8').split('\0').filter(Boolean).map((x) => x.slice(x.indexOf('\t') + 1) + (x.startsWith('100') ? '' : '/')),
    read: (paths, signal) => blobs(top, sha, paths, signal, store, noLazy),
    grep: async (names, within, signal) => {
      const files = within === false ? [':(top)', ...CODE.map((e) => `:(top,exclude,glob)**/*.${e}`)] : Array.isArray(within) ? within.map((p) => `:(top,literal)${p}`) : CODE.map((e) => `:(top,glob)${within === undefined ? '' : `${within.replace(/[\\*?[\]]/g, '\\$&')}/`}**/*.${e}`)
      // The name is an argument of its own and a fixed string, never a pattern nor a flag. Exit 1: no file holds it.
      const out = await git(top, ['grep', '-l', '-z', '-I', '-F', ...(within === false ? ['-w'] : []), '--full-name', ...names.flatMap((n) => ['-e', n]), sha, '--', ...files], signal, undefined, [0, 1], store, noLazy)
      return out.toString('utf8').split('\0').filter(Boolean).map((p) => p.slice(sha.length + 1))
    }
  }
}

/** A pull request whose commit no local clone has: its own files and their imports, a request each. */
function fromGithub(gh: GitHub, ref: PrRef, sha: string, own: string[], same: () => Promise<void>): Source {
  // Two PRs may start from one commit, each with files of its own to search.
  const files = createHash('sha256').update(JSON.stringify(own)).digest('hex')
  const texts = new Map<string, Promise<string | undefined>>()
  const text = (path: string, room?: Room, keep = 0) => {
    let t = texts.get(path)
    if (!t && room) {
      if (room.left <= keep) return (room.out = true), null
      room.left--
    }
    if (!t) texts.set(path, (t = fileAt(gh, ref, path, sha).catch((e: unknown) => {
      if (e instanceof GhError && e.code === 'notFound') return undefined
      texts.delete(path)
      throw e
    })))
    return t
  }
  const read = async (paths: string[], signal?: AbortSignal, room?: Room, keep?: number) => {
    const out: (string | null | undefined)[] = []
    for (let i = 0; i < paths.length; i += 8) {
      signal?.throwIfAborted()
      out.push(...(await Promise.all(paths.slice(i, i + 8).map((p) => text(p, room, keep)))))
    }
    await same()
    return out
  }
  return {
    key: JSON.stringify([ref.owner, ref.repo, ref.number, sha, files]),
    commit: sha,
    sha,
    scope: 'pr',
    tree: async (_, complete) => {
      const repo = `repos/${ref.owner}/${ref.repo}/git`
      const commit = await gh.rest<{ tree: { sha: string } }>(`${repo}/commits/${sha}`)
      // shortcut: a tree GitHub cuts (over 100,000 files) leaves some imports unresolved; read it folder by folder then.
      const { tree, truncated } = await gh.rest<{ truncated?: boolean; tree: { path: string; type: string; mode?: string }[] }>(`${repo}/trees/${encodeURIComponent(commit.tree.sha)}?recursive=1`)
      await same()
      if (complete && truncated) throw new Error('Incomplete review tree')
      return tree.filter((x) => x.type === 'blob').map((x) => (x.mode === '120000' ? `${x.path}/` : x.path))
    },
    read,
    grep: async (names, within, signal, room) => {
      if (within === false) return [] // `scope` says already that not everything is searched
      const files = own.filter((p) => CODE.includes(p.slice(p.lastIndexOf('.') + 1)))
      const got = await read(files, signal, room, KEEP_REMOTE_FILES)
      return files.filter((_, i) => names.some((n) => got[i]?.includes(n)))
    }
  }
}

/** The new side of a file the review shows with lines no commit has: its base with the review's hunks applied. Undefined when
 *  they do not fit there (a hunk left out moves the lines below it). */
function applyHunks(base: string, hunks: Hunk[]): string | undefined {
  const from = base.split('\n')
  const out: string[] = []
  let at = 0
  for (const hunk of hunks) {
    const olds = hunk.lines.filter((l) => l.type !== 'add')
    const start = olds.length ? olds[0].oldNo! - 1 : Number(/^@@ -(\d+)/.exec(hunk.header)?.[1] ?? at)
    if (start < at || olds.some((l, i) => from[start + i]?.replace(/\r$/, '') !== l.text.replace(/\r$/, ''))) return
    out.push(...from.slice(at, start))
    for (const l of hunk.lines) {
      if (l.type === 'del') continue
      out.push(l.text)
      if (l.newNo !== undefined && l.newNo !== out.length) return
    }
    at = start + olds.length
  }
  return [...out, ...from.slice(at)].join('\n')
}

/** Whether the commit has lines the hunks delete: at the end of a file that moves no line the review shows. */
function stillThere(lines: string[], base: string | undefined, hunks: Hunk[]): boolean {
  const grown = hunks.flatMap((h) => h.lines).reduce((n, l) => n + (l.type === 'add' ? 1 : l.type === 'del' ? -1 : 0), 0)
  if (base === undefined || base.split('\n').length + grown === lines.length) return false
  return hunks.some((h) => {
    let next = h.lines.find((l) => l.newNo !== undefined)?.newNo ?? 1
    return h.lines.some((l) => (l.type === 'del' ? lines[next - 1] === l.text.replace(/\r$/, '') : ((next = l.newNo! + 1), false)))
  })
}

/** The review's files whose new side is not the commit's: uncommitted lines under review. Null: the review deletes it. */
async function unsaved(top: string, review: Review, head: string, base: string | undefined, noLazy: boolean): Promise<Map<string, string | null>> {
  const files = review.files.filter((f) => isTreePath(f.path) && (f.hunks?.length || f.content?.head !== undefined || fileStatus(f) === 'deleted'))
  const [heads, bases] = await Promise.all([
    blobs(top, head, files.map((f) => f.path), undefined, undefined, noLazy),
    base ? blobs(top, base, files.map((f) => (f.previousPath && isTreePath(f.previousPath) ? f.previousPath : f.path)), undefined, undefined, noLazy) : []
  ])
  const out = new Map<string, string | null>()
  files.forEach((f, i) => {
    if (fileStatus(f) === 'deleted') return void (heads[i] !== undefined && out.set(f.path, null))
    const lines = heads[i]?.split(/\r?\n/)
    const shown = f.content?.head
    if (shown === undefined && (heads[i] === null || bases[i] === null)) return
    if (shown === undefined && lines && !stillThere(lines, bases[i] ?? undefined, f.hunks!) && f.hunks!.every((h) => h.lines.every((l) => l.type === 'del' || lines[l.newNo! - 1] === l.text.replace(/\r$/, '')))) return
    const text = shown ?? applyHunks(bases[i] ?? '', f.hunks!)
    if (text !== undefined && text !== heads[i]) out.set(f.path, text)
    if (text !== undefined && f.previousPath && f.previousPath !== f.path && heads[i] === undefined) out.set(f.previousPath, null)
  })
  return out
}
function over(source: Source, texts: Map<string, string | null>): Source {
  if (!texts.size) return source
  const id = createHash('sha256').update(JSON.stringify([...texts])).digest('hex')
  const under = (p: string, within: string | string[] | false | undefined) => within === undefined || (within === false ? !CODE.includes(p.slice(p.lastIndexOf('.') + 1)) : Array.isArray(within) ? within.includes(p) : p.startsWith(`${within}/`))
  return {
    ...source,
    sha: undefined,
    key: `${source.key} ${id}`,
    tree: async (signal, complete) => [...new Set([...(await source.tree(signal, complete)), ...texts.keys()])].filter((p) => texts.get(p.replace(/\/$/, '')) !== null),
    read: async (paths, signal) => {
      const rest = paths.filter((p) => !texts.has(p))
      const got = new Map((await source.read(rest, signal)).map((t, i) => [rest[i], t]))
      return paths.map((p) => (texts.has(p) ? (texts.get(p) ?? undefined) : got.get(p)))
    },
    grep: async (names, within, signal) => [
      ...(await source.grep(names, within, signal)).filter((p) => !texts.has(p)),
      ...[...texts].flatMap(([p, t]) => (t !== null && under(p, within) && names.some((n) => t.includes(n)) ? [p] : []))
    ]
  }
}

/** JSON has no undefined: a file that is not there goes as null, and one there was no room for as 0 (src/symbols-thread.mjs). */
const sent = (texts: (string | null | undefined)[]) => texts.map((x) => (x === null ? 0 : x ?? null))
type Answer = SymbolAnswer | { state: 'forms'; same: boolean[] } | { state: 'changed'; changes: SymbolChange[] }
/** `yields`: nobody asked for it. It ends as cancelled for the next one that somebody did, and never gets the larger heap. */
type Job = { source: Source; yields?: AbortController; room?: Room; signal: AbortSignal; rows: number; message: { id: number }; send?: (x: SymbolRows) => void; done(a: Answer): void; fail(e: Error): void }

/** The engine uses what came with this one. */
const NODE_MAJOR = 22
/** What runs the engine's script: this process's own program, or Node where that is Orca's Bun, which runs only what is built into it.
 *  Never one of the reviewed checkout. Node says itself where it is: a version manager's `node` is a script that needs the environment. */
export async function nodeProgram(checkout?: string | string[]): Promise<string> {
  if (!process.versions.bun) return process.execPath
  const avoid = Array.isArray(checkout) ? checkout : checkout ? [checkout] : []
  for (const file of findPrograms('node', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'], avoid)) {
    const said = await new Promise<string>((ok) => execProgram(file, ['-p', 'process.versions.node + " " + process.execPath'], { cwd: homedir(), timeout: 5000, avoid }, (e, out) => ok(e ? '' : String(out).trim())))
    const real = said.slice(said.indexOf(' ') + 1)
    if (parseInt(said) >= NODE_MAJOR && usable(real, avoid)) return real
  }
  throw new Error(coded('symbols.noNode'))
}

/** Which of the two processes has the larger heap, and with it the larger room for declarations: both at once could take 4 GB.
 *  `ended`: the commits where it ended one, not tried again as long as Verdict runs. */
type Larger = { held?: { busy(): boolean; drop(): void }; ended: Set<string> }

/** One process with TypeScript in it, and the searches it is asked for. `hovers`: they are given up all the time, so one that does
 *  not hear it at once keeps the process and what it has loaded. */
function engine(orca: OrcaWorkerApi, sources: Map<string, Source>, life: AbortSignal, larger: Larger, hovers = false) {
  const jobs = new Map<number, Job>()
  /** What each tab's searches loaded into the thread that runs now. */
  const inThread = new Map<string, string>()
  let thread: ChildProcess | undefined
  let program = ''
  let count = 0
  let idle: ReturnType<typeof setTimeout> | undefined
  /** The search the thread is on, how many reads it waits for, and the timer that ends it. */
  let turn: number | undefined
  let owed = 0
  let watch: ReturnType<typeof setTimeout> | undefined
  const heard = () => {
    clearTimeout(watch)
    const job = turn === undefined || owed ? undefined : jobs.get(turn)
    // It takes no search up: it cannot, or it ended and nothing told of it.
    if (turn === undefined && !owed && jobs.size) watch = setTimeout(() => (orca.log('symbols process: no answer'), fail('symbols process: no answer')), SILENT_MS)
    if (job) watch = setTimeout(stuck, job.signal.aborted && !hovers ? STOP_MS : SILENT_MS)
  }
  const cut = (job: Job): SymbolAnswer => (job.rows ? { state: 'found', limit: true, stopped: true, sent: job.rows } : { state: 'unknown', limit: true, stopped: true, cause: 'limit' })
  /** The checkout the thread has the larger heap for. */
  let wide: string | undefined
  /** The commits where a search nobody asked for cost the process: none is started by itself there again. */
  const quit = new Set<string>()
  const own = { busy: () => jobs.size > 0, drop: () => drop() }
  const isLarger = ({ disk, commit }: Source) => wide !== undefined && disk === wide && !larger.ended.has(commit)
  /** Starts over with the larger heap, for the search at work and those that wait. */
  const widen = (job: Job | undefined, free: unknown) => {
    const other = larger.held === own ? undefined : larger.held
    if (!job?.source.disk || job.yields || job.signal.aborted || isLarger(job.source) || larger.ended.has(job.source.commit) || other?.busy() || !(Number(free) > SPARE)) return false
    other?.drop()
    const loaded = [...inThread].filter(([, key]) => key === job.source.key)
    end()
    larger.held = own
    wide = job.source.disk
    for (const [tab, key] of loaded) inThread.set(tab, key)
    again()
    return true
  }
  const tooMuch = () => { if (wide !== undefined) for (const s of sources.values()) if (s.disk === wide) larger.ended.add(s.commit) }
  const end = () => {
    const gone = thread
    thread = turn = undefined
    owed = 0
    wide = undefined
    if (larger.held === own) larger.held = undefined
    clearTimeout(watch)
    inThread.clear()
    // One that could not start has no pid, and a kill would go to Verdict's own process group.
    if (gone?.pid) gone.kill('SIGKILL')
  }
  /** Ends the thread for the one search it does not come back from; those waiting behind it get a new one. */
  const stuck = () => {
    const job = jobs.get(turn!)
    jobs.delete(turn!)
    if (!job?.signal.aborted) tooMuch()
    if (job?.yields) quit.add(job.source.commit)
    end()
    job?.done(job.yields?.signal.aborted ? { state: 'cancelled' } : cut(job))
    again()
  }
  const post = ({ message, source, signal }: Job) => {
    // No `send`: it could not start, and its error event ends these searches.
    thread!.send?.({ ...message, larger: isLarger(source) })
    if (signal.aborted) thread!.send?.({ type: 'cancel', id: message.id })
  }
  /** Another thread for the searches there are. */
  const again = () => {
    try {
      if (jobs.size) thread = start()
    } catch (e) {
      orca.log(`symbols process: ${(e as Error).message}`)
      drop()
    }
    for (const job of jobs.values()) post(job)
    heard()
  }
  /** A thread that ended by itself, out of memory: that is the search it was on, too. One with the larger heap that took none up
   *  leaves them to another with the first. */
  const fell = (w: ChildProcess) => {
    if (w !== thread) return
    const first = wide === undefined
    tooMuch()
    if (turn !== undefined) stuck()
    else if (first) drop()
    else end(), again()
  }
  /** Ends the thread; a search still in it ends as cut short. */
  const drop = () => {
    end()
    for (const [id, job] of jobs) (jobs.delete(id), job.done(cut(job)))
  }
  /** Ends it when it never ran: that says nothing about the code, nor about a limit. */
  const fail = (why: string) => {
    for (const [id, job] of jobs) (jobs.delete(id), job.fail(new Error(why)))
    drop()
  }
  const rest = () => {
    clearTimeout(idle)
    if (thread && !jobs.size && !life.aborted) idle = setTimeout(() => drop(), IDLE_MS)
  }
  life.addEventListener('abort', () => (clearTimeout(idle), drop()), { once: true })

  const checkouts = (source?: Source) => [...new Set([...sources.values(), ...[...jobs.values()].map((job) => job.source), source].flatMap((s) => s?.disk ?? s?.top ?? []))]
  function start(source?: Source) {
    if (process.versions.bun && !usable(program, checkouts(source))) throw new Error(coded('symbols.noNode'))
    // Nothing of this process: no flags, no environment but what makes Orca's program run as Node. The thread only computes;
    // every read is asked for here. JSON: Bun and Node cannot read each other's other form.
    const w = fork(fileURLToPath(new URL('./symbols-process.mjs', import.meta.url)), wide === undefined ? [] : ['large'], { execPath: program, execArgv: [], env: { ELECTRON_RUN_AS_NODE: '1' }, serialization: 'json', stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
    let spoke = false
    w.unref()
    w.channel?.unref?.() // Bun has none
    w.on('message', (m: { type: 'turn'; id: number } | { type: 'log'; text: string } | { type: 'ask'; n: number; source: string; what: 'tree' | 'read' | 'grep' | 'more'; args: unknown[]; id: number } | ({ type: 'rows'; id: number } & Omit<SymbolRows, 'id'>) | { type: 'done'; id: number; answer?: Answer; error?: string }) => {
      spoke = true
      if (w !== thread) return
      if (m.type === 'log') return orca.log(`symbols: ${m.text}`)
      if (m.type === 'turn') return (turn = m.id), heard()
      if (m.type === 'ask') {
        if (m.what === 'more' && widen(jobs.get(m.id), m.args[0])) return
        owed++
        heard()
        const { signal, room } = jobs.get(m.id) ?? {}
        const from = sources.get(m.source)
        const answer = !from ? Promise.reject(new Error('unknown source')) : m.what === 'more' ? Promise.resolve(false) : m.what === 'tree' ? from.tree(signal) : m.what === 'read' ? from.read(m.args[0] as string[], signal, room).then(sent) : from.grep(m.args[0] as string[], (m.args[1] ?? undefined) as string | false | undefined, signal, room)
        const tell = (told: object) => {
          if (w !== thread) return
          owed--
          w.send?.({ type: 'told', n: m.n, ...told })
          heard()
        }
        void answer.then((value) => tell({ value }), (e: unknown) => tell({ error: e instanceof Error ? e.message : String(e) }))
        return
      }
      const job = jobs.get(m.id)
      if (!job) return
      if (m.type === 'rows') {
        const { rows, searched, files, unsure } = m
        job.rows += rows.length
        heard()
        return job.send?.({ rows, searched, files, unsure })
      }
      jobs.delete(m.id)
      turn = undefined
      heard()
      const { answer } = m
      if (answer?.state === 'found') job.done({ ...answer, ...(job.rows ? { sent: job.rows } : {}), ...(job.source.scope ? { scope: job.source.scope } : {}), ...(job.room?.out && !answer.places ? { limit: true } : {}) })
      else if (answer?.state === 'unknown' || (answer?.state === 'type' && answer.unsure)) {
        // Without a clone no package can be read either, and `out` is GitHub's limit, not ours.
        const cause = answer.limit ? (job.room?.out ? 'remote' : 'limit') : answer.cause === 'packages' && job.source.scope ? 'remote' : answer.cause
        job.done({ ...answer, ...(cause ? { cause } : {}) } as Answer)
      } else if (answer) job.done(answer)
      else job.fail(new Error(m.error))
      rest()
    })
    // Out of memory ends that process alone; the next search starts another.
    w.on('error', (e) => {
      // It ended before it heard anything, and the channel says so first: its exit tells why.
      if (w.pid && !spoke) return
      orca.log(`symbols process: ${e.message}`)
      fell(w)
    })
    w.on('exit', (code, signal) => {
      const why = `symbols process ended: ${signal ?? code}`
      if (w === thread) orca.log(why)
      if (w === thread && !spoke && wide === undefined) fail(why)
      fell(w)
    })
    return w
  }

  const begin = (message: { type: string; id: number; [more: string]: unknown }, job: Pick<Job, 'source' | 'room' | 'signal' | 'send' | 'yields'>) => new Promise<Answer>((done, fail) => {
    if (!job.yields) for (const other of jobs.values()) other.yields?.abort()
    job.signal.addEventListener('abort', () => {
      thread?.send?.({ type: 'cancel', id: message.id })
      if (turn === message.id) heard()
    }, { once: true })
    const mine = { ...job, rows: 0, message, done, fail }
    jobs.set(message.id, mine)
    post(mine)
    if (turn === undefined) heard()
  })

  return {
    /** Before `find` and `compare`: they start the process at once. */
    async ready(source: Source) {
      if (!thread) program = await nodeProgram(checkouts(source)).catch((e: Error) => {
        orca.log(`symbols process: no Node.js ${NODE_MAJOR} or later found to run it`)
        throw e
      })
    },
    /** Whether nothing is to be looked for by itself there. */
    leaves: (source: Source) => quit.has(source.commit),
    /** Whether a search still reads from it. */
    reads: (key: string) => [...jobs.values()].some((j) => j.source.key === key),
    /** What the thread has loaded for a tab's side. */
    loaded: (commit: string) => (thread ? sources.get(inThread.get(commit) ?? '') : undefined),
    find(commit: string, source: Source, what: object, stop: AbortSignal, room?: Room, send?: Job['send'], yields?: AbortController): Promise<SymbolAnswer> {
      stop.throwIfAborted()
      clearTimeout(idle)
      thread ??= start(source)
      inThread.set(commit, source.key)
      const n = ++count
      const message = { type: 'find', id: n, source: source.key, disk: source.disk, remote: !!source.scope, ...what }
      return begin(message, { source, room, signal: yields ? AbortSignal.any([stop, yields.signal]) : stop, send, yields }).then((a) => (a.state === 'found' && a.more ? { ...a, resume: n } : a) as SymbolAnswer)
    },
    /** `forms`, or `changed`: from two texts. */
    compare(type: 'forms' | 'changed', what: object, source: Source, stop: AbortSignal, yields?: AbortController) {
      stop.throwIfAborted()
      clearTimeout(idle)
      thread ??= start(source)
      return begin({ type, id: ++count, ...what }, { source, signal: yields ? AbortSignal.any([stop, yields.signal]) : stop, yields })
    }
  }
}

/** Orca's worker context (an aborted request ends its search there). */
export function symbolRequests(orca: OrcaWorkerApi, deps: Deps, life: AbortSignal) {
  const sources = new Map<string, Source>()
  let wantsServer: boolean | undefined
  let retryServerSetting = true
  let settingSync = 0
  let panelOffNotice = false
  const readServerSetting = async (current = () => true) => {
    try {
      const value = await orca.settings.get('symbolServerBeta') === true
      if (!current()) return
      wantsServer = value
      retryServerSetting = false
      return wantsServer
    } catch {
      if (current()) retryServerSetting = true
      return undefined
    }
  }
  const release = sharedServerRelease({
    log: (message) => orca.log(message),
    workspaces: deps.workspaces,
    onEnabled: async () => { await orca.settings.set('symbolServerBeta', true); wantsServer = true },
    onDisabled: async () => {
      // Orca sends the write's notification before replying to settings.set.
      panelOffNotice = true
      try { await orca.settings.set('symbolServerBeta', false) }
      finally { panelOffNotice = false }
    }
  })
  const shared = sharedTypeScript(life, (reason) => orca.log(`symbols shared fallback: ${reason}`), release)
  const syncServer = async (changed = false) => {
    const reading = settingSync
    const wasOn = wantsServer === true || release.enabled()
    const value = await readServerSetting(() => reading === settingSync)
    if (value === true) {
      if (!release.enabled() && (await release.action('restore')).state === 'ready') shared?.warm()
    } else if (value === false && (changed || wasOn)) {
      shared?.disable()
      release.stop()
      await release.action('off', undefined, async () => await readServerSetting() === false)
    }
  }
  const watched = orca.settings.onDidChange(({ key }) => {
    if (key !== 'symbolServerBeta') return
    settingSync++
    if (panelOffNotice) {
      panelOffNotice = false
      wantsServer = false
      release.stop()
      return
    }
    return syncServer(true).catch(() => {})
  })
  void syncServer().catch(() => {})
  void release.tick().catch(() => {})
  const maintenance = setInterval(() => void release.tick().catch(() => {}), 60 * 60 * 1000)
  life.addEventListener('abort', () => clearInterval(maintenance), { once: true })
  life.addEventListener('abort', () => watched.dispose(), { once: true })
  orca.panels.handle('symbols.server', async ({ action, agreement }, { panel }) => {
    if (action === 'enable' || action === 'accept' || action === 'open') {
      const workspace = await deps.tabWs(panel.id, false).catch(() => undefined)
      if (workspace) release.exclude(workspace.path)
    }
    if (action === 'open') {
      const state = await release.action('status')
      if (state.state === 'confirm' || state.state === 'confirm-local') {
        await release.action('cancel')
        if (await readServerSetting()) await release.action('restore')
      }
      return { ...await release.action('status'), enabled: release.enabled() }
    }
    if (action === 'off' || action === 'cancel') {
      if (action === 'off') settingSync++
      shared?.disable()
      release.stop()
    }
    const state = await release.action(action, agreement)
    if (state.state === 'ready') shared?.warm()
    return { ...state, enabled: release.enabled() }
  })
  let sharedQuiet = new AbortController()
  orca.panels.handle('symbols.close', (_, { panel }) => { shared?.close(panel.id) })
  const larger: Larger = { ended: new Set() }
  const searches = engine(orca, sources, life, larger)
  // Not in the searches' process: F12 never waits for a hover, and what it loaded stays.
  const hovers = engine(orca, sources, life, larger, true)
  const npmCache = npmTypesCache()
  const npmOffers = new Map<string, { source: Source; spot: SymbolSpot; owners: string[]; commit: string; budget: string; left?: number; shared?: true; at: number }>()
  let npmStop = new AbortController()
  let checkSharedTypes = false
  const npmOff = () => {
    npmStop.abort()
    npmStop = new AbortController()
    npmOffers.clear()
    void npmCache.off()
  }
  const readNpmSetting = async () => {
    const value = await orca.storage.get(NPM_TYPES_KEY).catch(() => null)
    checkSharedTypes = (value as { on?: boolean } | null)?.on === true
    if (!npmTypesEnabled(value)) npmOff()
  }
  const npmSetting = orca.storage.onDidChange(({ key }) => {
    if (key === NPM_TYPES_KEY) void readNpmSetting()
  })
  void readNpmSetting()
  life.addEventListener('abort', () => { npmSetting.dispose(); npmStop.abort() }, { once: true })
  orca.panels.handle('symbols.npmTypes', async ({ id }, { panel, signal }) => {
    const key = JSON.stringify([panel.id, id])
    const offer = npmOffers.get(key)
    npmOffers.delete(key)
    if (signal.aborted) return null
    if (!offer) return null
    if (Date.now() - offer.at > 10_000) return { reason: 'npmProject' as const }
    const stop = AbortSignal.any([signal, npmStop.signal, life])
    const setting = await orca.storage.get(NPM_TYPES_KEY).catch(() => null)
    const consent = npmTypesEnabled(setting)
    if (stop.aborted) return null
    if (offer.shared && (setting as { on?: boolean } | null)?.on !== true) return null
    if (!offer.shared && !consent) return { reason: 'npmConsent' as const }
    const { source, spot, owners, commit, budget } = offer
    const allowance = source.scope ? hoverRoom(budget, offer.left) : undefined
    const failure: { reason: NpmTypeCause } = { reason: 'npmOwner' }
    const setReason = (reason: NpmTypeCause) => { failure.reason = reason }
    try {
      if (offer.shared) {
        setReason('npmProject')
        await hovers.ready(source)
        if (stop.aborted) return null
        const own = await hovers.find(commit, source, { want: 'type', spot }, stop, allowance?.room)
        if (stop.aborted) return null
        if (own.state === 'type' && !own.unsure) return { confirmed: true as const }
        if (own.state !== 'unknown' && own.state !== 'type') return null
        if (!consent) return { reason: 'npmConsent' as const }
        if (own.cause === 'version' || own.cause && !['remote', 'packages'].includes(own.cause)) return own
        setReason('npmOwner')
      }
      const excluded = [...owners]
      if (source.gitRoot) {
        const key = '^remote[.].*[.](url|pushurl)$'
        const publicUrl = '^(https?://|ssh://)?([A-Za-z0-9_.-]+@)?[A-Za-z0-9_.:-]+[/:][A-Za-z0-9_./-]+$'
        const fromGit = async (args: string[]) => String(await git(source.gitRoot!, ['config', ...args], stop, undefined, [0, 1])).split('\n').filter(Boolean)
        const all = await fromGit(['--name-only', '--get-regexp', key])
        const remotes = await fromGit(['--get-regexp', key, publicUrl])
        if (all.length !== remotes.length) return failure
        for (const remote of remotes) {
          const found = npmRemoteOwners(remote.split(/\s+/)[1] ?? '')
          if (!found) return failure
          excluded.push(...found)
        }
      }
      if (!excluded.length) return failure
      setReason('npmProject')
      const candidates = await hovers.find(commit, source, { want: 'type', spot, npmCandidates: true }, stop, allowance?.room)
      if (stop.aborted) return null
      if ('limit' in candidates && candidates.limit) setReason('npmLimit')
      if (!candidates.npmMissing?.length) return failure
      if (candidates.npmMissing.length > 8) setReason('npmLimit')
      const declarations = await npmDeclarations(source, excluded, spot.path, candidates.npmMissing.slice(0, 8), npmCache, stop,
        (name) => orca.panels.post('symbols.npmLoading', { id, name }, { panel: panel.id }), allowance?.room,
        (cause) => { if (failure.reason === 'npmProject' || cause === 'npmLimit' || cause === 'npmNetwork' && failure.reason !== 'npmLimit') setReason(cause) })
      if (stop.aborted) return null
      if (!declarations) return failure
      const answer = await hovers.find(commit, source, { want: 'type', spot, declarations }, stop, allowance?.room)
      if (stop.aborted) return null
      if ('limit' in answer && answer.limit) setReason('npmLimit')
      if (answer.state !== 'type') return failure
      return answer.cause !== 'version' && answer.unsure
        ? { ...answer, unsure: true as const, cause: failure.reason } : answer
    } catch { return stop.aborted ? null : failure }
    finally { allowance?.release() }
  })

  const hovered = new Map<string, number>()
  function hoverRoom(key: string, left = HOVER_REMOTE_FILES) {
    const used = hovered.get(key) ?? 0
    const room: Room = { left: Math.min(left, HOVER_REMOTE_TOTAL - used) }
    hovered.set(key, used + room.left)
    return { room, release: () => { hovered.set(key, (hovered.get(key) ?? 0) - room.left) } }
  }
  const mergeBases = new Map<string, string>()
  let retry: AbortController | undefined
  const fetchCommit = objectStores(life, (path) => [...sources.values()].some((s) => s.storePath === path && (searches.reads(s.key) || hovers.reads(s.key))))

  /** The commit a side is read at, from where this machine or GitHub has it. */
  async function sourceOf(panel: string, { ref, github, files }: SymbolWhere, { follow, noLazy = false, signal }: {
    follow?: (result: Promise<Source | 'limit' | 'fetch' | undefined>) => void
    noLazy?: boolean
    /** Ends per-request reads and prevents a new commit download from starting. */
    signal?: AbortSignal
  } = {}): Promise<Source> {
    const refs = typeof ref === 'string' ? ref.split('...') : []
    if (!refs.length || refs.length > 2 || !refs.every(isSafeRef)) throw new Error('ref must be a plain git ref')
    if (github && (!isRepoSlug(github.owner, github.repo) || !refs.every((x) => /^[0-9a-f]{40}$/.test(x)))) throw new Error(coded('gh.err.invalid', { detail: 'expected a PR repository and commit' }))
    const ws = await deps.tabWs(panel, !github).catch((e: unknown) => {
      if (!github) throw e
      return undefined
    })
    const top = ws && await gitTop(ws.path)
    if (top) {
      const args = refs.length === 2 ? ['merge-base', ...refs] : ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]
      const readRef = (args: string[]) => noLazy
        ? git(top, args, signal, undefined, [0], undefined, true).then((x) => x.toString('utf8').trim())
        : run(top, args).then((x) => x.trim())
      const sha = await readRef(args).catch((e: unknown) => {
        if (!github) throw e
        return undefined
      })
      if (sha) {
        const source = fromGit(top, sha, undefined, noLazy)
        if (github || refs.length === 2) return source
        const parsed = parseReview(await deps.tabText(panel))
        if (!parsed.ok) return source
        const { review } = parsed
        // A pinned head is the diff exactly; without one the review may show lines no commit has. Its base side is as written.
        const { repo } = review
        if (!repo || repo.headSha || ref === repo.mergeBase) return source
        const base = repo.mergeBase && isSafeRef(repo.mergeBase) ? repo.mergeBase : isSafeRef(repo.base) ? await readRef(['merge-base', repo.base, sha]).catch(() => undefined) : undefined
        return over(source, await unsaved(top, review, sha, base, noLazy))
      }
    }
    const checkout = top ?? ws?.path
    const exec = ghExec([checkout], undefined, undefined, signal)
    // A bound tab reads as the account it was opened with, as file.read does.
    const account = ws ? await githubAccount(exec) : undefined
    const gh = account ? githubCom(exec) : new GitHub(exec)
    const verify = async (login?: string, reader = exec) => {
      if (login && (await viewerNow(githubCom(reader))).toLowerCase() !== login) throw new GhError('account', '')
    }
    const same = () => verify(account)
    const pr = { owner: github!.owner, repo: github!.repo, number: github!.number }
    const compare = JSON.stringify([pr.owner, pr.repo, ref])
    const sha = refs[1] ? mergeBases.get(compare) ?? await (same().then(() => mergeBaseOf(gh, pr, refs[0], refs[1]))) : ref
    if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha)) throw new Error(coded('gh.err.invalid', { detail: 'expected a PR commit' }))
    if (refs[1] && !mergeBases.has(compare)) {
      mergeBases.set(compare, sha)
      if (mergeBases.size > 16) mergeBases.delete(mergeBases.keys().next().value!)
    }
    const slug = `${pr.owner.toLowerCase()}/${pr.repo.toLowerCase()}`
    const identify = (reader = exec) => account ? Promise.resolve(account) : githubAccount(reader)
    const local = (store: ObjectStore) => ({ ...fromGit(store.path, sha, store), top: checkout, storePath: store.path })
    const use = async (result: FetchResult) => {
      if (!result || typeof result === 'string') return result
      return !result.account || await identify() === result.account ? local(result) : 'fetch' as const
    }
    const store = await fetchCommit.ready(slug, sha, checkout)
    if (store && (follow || store.disk)) {
      const source = await use(store)
      if (typeof source === 'object') return source
    } else if (follow) {
      const fetchExec = signal ? ghExec([checkout]) : exec
      follow(fetchCommit.start(slug, sha, checkout, () => identify(fetchExec), (login) => verify(login, fetchExec), signal).then(use))
    }
    await same()
    const source = fromGithub(gh, pr, sha, (files ?? []).filter(isTreePath), same)
    return { ...source, key: JSON.stringify([source.key, checkout]), top: checkout }
  }
  function keep(source: Source) {
    const had = sources.get(source.key) ?? source
    sources.delete(source.key)
    sources.set(source.key, had)
    // The thread keeps two sides loaded; a search still running holds its own.
    for (const key of [...sources.keys()].slice(0, -4)) if (!searches.reads(key) && !hovers.reads(key)) sources.delete(key)
    return had
  }
  async function kept(panel: string, where: SymbolWhere, options?: Parameters<typeof sourceOf>[2]) {
    return keep(await sourceOf(panel, where, options))
  }

  async function afterFetch(initial: Promise<SymbolAnswer>, pending: Promise<Source | 'limit' | 'fetch' | undefined> | undefined, signal: AbortSignal, read: (source: Source) => Promise<SymbolAnswer>): Promise<SymbolAnswer> {
    if (!pending) return initial
    const original = await initial.then((answer) => ({ answer }), (error: unknown) => ({ error }))
    const answer = 'answer' in original ? original.answer : undefined
    // With all of the commit a type that is not sure may be a better one.
    const had = answer?.state === 'type' ? answer : undefined
    if (answer && !had?.unsure && ['type', 'found', 'library', 'none'].includes(answer.state)) return answer
    const result = await new Promise<Source | 'limit' | 'fetch' | undefined>((done, fail) => {
      const cancel = () => done(undefined)
      if (signal.aborted) return cancel()
      signal.addEventListener('abort', cancel, { once: true })
      void pending.then(done, fail).finally(() => signal.removeEventListener('abort', cancel))
    })
    if (!signal.aborted && typeof result === 'object') {
      if (!had) return read(keep(result))
      const next = await read(keep(result)).catch(() => undefined)
      return next?.state === 'type' ? next : had
    }
    if ('error' in original) throw original.error
    if (result && answer && 'cause' in answer && answer.cause === 'remote') return { ...answer, cause: result === 'limit' ? 'fetchLimit' : 'fetch' }
    return original.answer
  }
  /** A name of the code, or of a package in a package.json. */
  const validSpot = (s: SymbolSpot) => isTreePath(s?.path) && [s.line, s.col].every((n) => Number.isSafeInteger(n) && n > 0) && typeof s.word === 'string' && (PACKAGE_JSON.test(s.path) ? /^(@[\w.~-]+\/)?[\w.~-]{1,214}$/ : /^#?[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]{0,199}$/u).test(s.word)

  orca.panels.handle('symbols.find', async ({ id, want, where, spot, resume, loaded, quiet }, { panel, signal }) => {
    if (!validSpot(spot)) throw new Error('expected a name at a line and column of a file')
    const commit = JSON.stringify([panel.id, where?.ref, where?.github])
    const stop = AbortSignal.any([signal, life])
    let pending: Promise<Source | 'limit' | 'fetch' | undefined> | undefined
    const follow = (result: NonNullable<typeof pending>) => { pending = result }
    // Only what somebody asked for fetches a commit: a press here, and the switch for potential issues in new code (new-code-requests.ts).
    const explicit = !loaded && !quiet && (want === 'type' || want === 'definition')
    if (explicit) {
      retry?.abort()
      retry = new AbortController()
    }
    const waiting = explicit && retry ? AbortSignal.any([stop, retry.signal]) : stop
    const useShared = want !== 'usages' && !!shared
    if (useShared && retryServerSetting) await syncServer().catch(() => {})
    if (useShared && shared.enabled() && await readServerSetting() === false) {
      release.stop()
      shared.disable()
      void release.action('off', undefined, async () => await readServerSetting() === false).catch(() => {})
    }
    if (useShared && shared.enabled() && !quiet && !loaded && want !== 'type') {
      sharedQuiet.abort()
      sharedQuiet = new AbortController()
    }
    const answered = (engine: 'shared' | 'existing', answer: SymbolAnswer): SymbolAnswer => {
      if (useShared && shared.enabled() && answer.state !== 'cancelled' && answer.state !== 'gone')
        orca.log(`symbols engine: ${engine} ${want} (${answer.state})`)
      return answer
    }
    const share = async (source: Source) => {
      if (!useShared || !shared.enabled()) return
      if (source.top) release.exclude(source.top)
      if (source.disk) release.exclude(source.disk)
      const answer = await shared.find(panel.id, commit, source, want, spot, quiet ? AbortSignal.any([stop, sharedQuiet.signal]) : stop, loaded, await orca.settings.get('symbolPackageBeta').catch(() => false) === true)
      if (answer) return answered('shared', answer)
    }
    if (want === 'type') {
      const at = JSON.stringify([where?.ref, where?.github])
      const owners = [where.github?.owner, ...(where.owners ?? [])].filter((x): x is string => typeof x === 'string')
      const rememberOffer = (source: Source, left?: number, shared?: true) => {
        if (npmOffers.size >= 64) npmOffers.delete(npmOffers.keys().next().value!)
        npmOffers.set(JSON.stringify([panel.id, id]), { source, spot, owners, commit, budget: at, left, shared, at: Date.now() })
      }
      const offer = async (answer: SymbolAnswer, source: Source, left?: number): Promise<SymbolAnswer> => {
        if (!(answer.state === 'unknown' || answer.state === 'type' && answer.unsure) || quiet || loaded || stop.aborted ||
            answer.cause && !['packages', 'remote'].includes(answer.cause)) return answer
        const setting = await orca.storage.get(NPM_TYPES_KEY).catch(() => null)
        if (!npmTypesEnabled(setting)) {
          if ((setting as { on?: boolean } | null)?.on === true) return { ...answer, cause: 'npmConsent' }
          return answer
        }
        rememberOffer(source, left)
        return { ...answer, ...(!answer.cause ? { cause: 'npmProject' as const } : {}), npmOffer: true }
      }
      const read = async (source: Source): Promise<SymbolAnswer> => {
        const sharedAnswer = await share(source)
        const sharedAny = sharedAnswer?.state === 'type' && /\bany\b/.test(sharedAnswer.signature)
        if (sharedAnswer?.state === 'type' && !sharedAny && checkSharedTypes && !quiet && !loaded && !stop.aborted) {
          rememberOffer(source, undefined, true)
          return { ...sharedAnswer, npmOffer: true }
        }
        // The shared server does not say whether an `any` is all there is to know: the other engine does, of its own answer.
        if (sharedAnswer && !sharedAny) return sharedAnswer
        await hovers.ready(source)
        const allowance = source.scope ? hoverRoom(at) : undefined
        const own = hovers.find(commit, source, { want, spot }, stop, allowance?.room).finally(() => allowance?.release())
        if (!sharedAnswer) return offer(answered('existing', await own), source, allowance?.room.left)
        const told = await own.catch(() => undefined)
        // `import x` alone names no type either; below another signature it only says where that is from.
        const bare = (a: SymbolAnswer) => a.state === 'type' && /^import |(^|: )any$/.test(a.signature.replace(/\nimport .*$/, ''))
        return offer(told?.state === 'type' && (bare(sharedAnswer) || !bare(told)) ? answered('existing', told) : sharedAnswer, source, allowance?.room.left)
      }
      const source = await kept(panel.id, where, { follow: explicit ? follow : undefined, noLazy: !!quiet })
      return afterFetch(read(source), pending, waiting, read)
    }
    if (loaded && useShared && shared.loaded(panel.id, commit)) {
      const answer = await share(await kept(panel.id, where))
      if (answer) return answer
    }
    const ready = searches.loaded(commit)
    // The link under the pointer starts nothing and asks GitHub nothing.
    if (loaded && (!ready || ready.scope)) return { state: 'gone' as const }
    const read = async (source: Source) => {
      if (useShared && !loaded) {
        const answer = await share(source)
        if (answer) return answer
      }
      await searches.ready(source)
      return searches.find(commit, source, { want, spot, first: (where.files ?? []).filter(isTreePath), resume, loaded }, stop,
        source.scope ? { left: MAX_REMOTE_FILES } : undefined, (x) => orca.panels.post('symbols.live', { id, ...x }, { panel: panel.id }), quiet && new AbortController()).then((answer) => answered('existing', answer))
    }
    const source = loaded ? ready! : await kept(panel.id, where, { follow: explicit ? follow : undefined, noLazy: !!quiet })
    if (quiet && searches.leaves(source)) return { state: 'gone' as const }
    return afterFetch(read(source), pending, waiting, read)
  })
  /** The exports of a file that changed for the code that uses them. Null: without a clone only the review's own files can be searched, or a
   *  search here ended the process. */
  orca.panels.handle('symbols.changed', async ({ was, now }, { panel, signal }) => {
    if (![was, now].every((side) => isTreePath(side?.path))) throw new Error('path must be inside the repository')
    const stop = AbortSignal.any([signal, life])
    const after = await kept(panel.id, now, { noLazy: true })
    if (after.scope || searches.leaves(after)) return { changes: null }
    const before = await kept(panel.id, was, { noLazy: true })
    const texts = await Promise.all([before.read([was.path], stop), after.read([now.path], stop)])
    if (texts.some(([text]) => text === null)) return { missing: true as const }
    const [a, b] = texts.map(([text]) => text ?? '')
    if (!a || a.length + b.length > MAX_FORM_TEXT) return { changes: [] }
    await searches.ready(after)
    const answer = await searches.compare('changed', { was: [was.path, a], now: [now.path, b] }, after, stop, new AbortController())
    return { changes: answer.state === 'changed' ? answer.changes : undefined }
  })
  orca.panels.handle('forms.prove', async ({ was, now, spans, shown }, { panel, signal }) => {
    if (!isTreePath(was?.path) || !isTreePath(now?.path)) throw new Error('path must be inside the repository')
    const stop = AbortSignal.any([signal, life])
    const [before, after] = await Promise.all([was, now].map(async (side) => {
      const source = await kept(panel.id, side, { noLazy: true })
      return { source, text: (await source.read([side.path], stop))[0] }
    }))
    const none = { same: spans.map(() => false) }
    if (typeof before.text !== 'string' || typeof after.text !== 'string' || before.text.length + after.text.length > MAX_FORM_TEXT) return none
    // The file may have changed since its lines were read.
    if (!showsThese(shown, before.text.split('\n'), after.text.split('\n'))) return none
    await searches.ready(after.source)
    const answer = await searches.compare('forms', { path: now.path, was: before.text, now: after.text, spans }, after.source, stop)
    return answer.state === 'forms' ? { same: answer.same } : none
  })
  /** A file as its review shows it, for the reader: with uncommitted lines it is not the commit's. */
  orca.panels.handle('symbols.text', async ({ where, path }, { panel, signal }) => {
    if (!isTreePath(path)) throw new Error('path must be inside the repository')
    const [text] = await (await kept(panel.id, where)).read([path], signal)
    if (text === undefined || text === null) throw new Error(coded('git.noPath', { path, ref: where.ref }))
    return partsOf({ text })
  })
  return { sourceOf: kept }
}
