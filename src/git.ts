/** `git diff base...head` → review files. Node only: used by the worker and the MCP server, never the editor. */
import { execFile, spawn } from 'node:child_process'
import { accessSync, constants, realpathSync, statSync } from 'node:fs'
import { lstat, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve as fullPath, sep } from 'node:path'
import { bothSides, type CitedFile, isRepoPath, isTreePath, type DiffLine, type Hunk, type ReviewFile } from './format'
import { coded } from './i18n'

const WIN = process.platform === 'win32'
/** A folder named in full: `/x`; on Windows `C:\x` or `\\srv\x`, never `\x` or `C:x`, which depend on the current drive or folder. */
export const isFullPath = (dir: string) => (WIN ? /^([A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(dir) : dir.startsWith('/'))
/** PATH's folders as the system splits them: on Windows `;` inside quotes is part of a folder. */
const pathDirs = (path: string) => (WIN ? [...path.matchAll(/(?:"[^"]*"?|[^;"])+/g)].map((m) => m[0].replaceAll('"', '')) : path.split(':'))
/** A folder without its trailing separators (on Unix `\\` is a letter of the name). */
const trim = (d: string) => d.replace(WIN ? /[\\/]+$/ : /\/+$/, '')
/** Paths compare without case where the file system ignores it (Windows, macOS). */
const same = (a: string, b: string) => (WIN || process.platform === 'darwin' ? a.toLowerCase() === b.toLowerCase() : a === b)
const realOr = (p: string) => {
  try {
    return realpathSync.native(p)
  } catch {
    return p
  }
}
const exists = (p: string) => {
  try {
    statSync(p)
    return true
  } catch {
    return false
  }
}
/** The home folder and a root are the person's own or hold everything: never a checkout a PR author fills. */
const own = (d: string) => /^([A-Za-z]:)?$/.test(d) || same(d, realOr(homedir()))
/** The checkouts the folders in `avoid` are in, as given and as they really are: the nearest folder up holding `.git` (a
 *  worktree's is a file), else the folder itself. Found by walking up, not `git rev-parse`: this decides which git runs. */
function checkoutsOf(avoid: string[]): string[] {
  const top = (from: string) => {
    for (let d = from; ; d = dirname(d)) {
      if (exists(join(d, '.git'))) return own(trim(d)) ? from : d // a dotfiles repository at ~ is not the checkout
      if (dirname(d) === d) return from
    }
  }
  const paths = new Set(avoid.flatMap((dir) => [fullPath(dir), realOr(dir)]))
  const tops = [...new Set([...paths].map(top))].flatMap((t) => [t, realOr(t)])
  return [...new Set(tops.map(trim))].filter((t) => !own(t))
}
/** `file` (a program or a folder) lies in one of the checkouts `tops`, where it is named or where it really is. */
const within = (file: string, tops: string[]) => {
  if (!tops.length) return false
  const at = [fullPath(file), realOr(file)]
  return tops.some((t) => at.some((f) => same(f.slice(0, t.length + 1), t + sep) || same(f, t)))
}
/** `file` lies outside the checkout `dir` is in, both where it is named and where it really is: a checkout's own files
 *  never run as a program of ours. */
export const outside = (file: string, dir: string) => outsideProgram(file, checkoutsOf([dir]))
const outsideProgram = (file: string, tops: string[]) => !within(file, tops) && !within(dirname(file), tops)
const fits = (file: string, tops: string[]) => isFullPath(file) && isProgram(file) && outsideProgram(file, tops)
/** One rule for every program we start, found or given: named in full, executable, outside each checkout in `avoid`. */
export const usable = (file: string, avoid: string[] = []) => fits(file, checkoutsOf(avoid))
/** `env` for a program started in the checkouts `avoid`: PATH keeps only folders named in full and outside them, so what
 *  it starts in turn is not read from there either; none left: no PATH, the system's own folders. */
export const programEnv = (avoid: string[], env: Record<string, string | undefined> = process.env) => envFor(checkoutsOf(avoid), env)
// An empty PATH goes too: an empty folder in it is the working folder to sh and execvp.
function envFor(tops: string[], env: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  if (env.PATH === undefined) return env
  const keep = pathDirs(env.PATH).filter((d) => isFullPath(d) && !within(d, tops))
  const { PATH: _, ...rest } = env
  return keep.length ? { ...rest, PATH: keep.map((d) => (WIN && d.includes(';') ? `"${d}"` : d)).join(WIN ? ';' : ':') } : rest
}
/** A file this process may start: on Unix one it may execute, as execFile's own search takes. */
export function isProgram(file: string): boolean {
  try {
    if (!statSync(file).isFile()) return false
    if (!WIN) accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

// Programs started from here (git, gh, the agent CLIs) and what they start in turn look a bare name up on PATH: without
// empty or relative entries, none of them is read from the folder it runs in, a checkout. The plugin worker and the MCP
// server are processes of their own, so this reaches their children. On Windows the variable also keeps those children
// from looking in their working folder first, where they know it (our own calls do not rely on it: Node 18 and 20 ignore it).
// An empty PATH stays as it is here: our own lookup then finds nothing, as the person set it.
if (process.env.PATH) {
  const env = programEnv([])
  if (env.PATH === undefined) delete process.env.PATH
  else process.env.PATH = env.PATH
}
if (WIN) process.env.NoDefaultCurrentDirectoryInExePath = '1'

/** The full paths `name` has on PATH, then in `more`, in that order: only folders named in full, and never a file that really
 *  lies inside one of `avoid` (the checkout it is about to run in, also through a link). On Windows only .com and .exe, as Node
 *  starts without a shell. The folder is not normalised: `a/../b` goes through the link `a` as the system's own search does. */
export const findPrograms = (name: string, path: string, more: string[] = [], avoid: string[] = []): string[] => [...new Set(programs(name, path, more, checkoutsOf(avoid)))]
function* programs(name: string, path: string, more: string[], tops: string[]) {
  for (const dir of [...pathDirs(path), ...more]) {
    if (!isFullPath(dir)) continue
    for (const ext of WIN ? ['.com', '.exe'] : ['']) {
      const file = `${trim(dir)}${WIN ? '\\' : '/'}${name}${ext}`
      if (fits(file, tops)) yield file
    }
  }
}

/** The file itself would not start: not a program that ran and failed, nor a machine out of processes or memory. */
export const unstartable = (e: Error | null): e is Error => !!e && !!(e as { syscall?: string }).syscall?.startsWith('spawn') && !['EAGAIN', 'EMFILE', 'ENFILE', 'ENOMEM', 'E2BIG'].includes(String((e as { code?: unknown }).code))
/** Where a bare name is looked up with no PATH, as Node does. */
export const pathOr = (path: string | undefined) => path ?? (WIN ? '' : '/usr/bin:/bin')
/** execFile for git and gh; every call of them goes through here. A bare name is looked up as findPrograms does, away from
 *  the folders the call works in (its cwd, else this process's, and git's -C) and any extra checkouts in `avoid`. A program not
 *  found is the ENOENT it always was. PATH unset searches /usr/bin:/bin, as Node does. Looked up on each call (a few stats),
 *  so a PATH folder that gains the program wins at once; one that cannot start (a script whose interpreter is gone, a binary
 *  for another machine) gives way to the next, as execvp does; none starts: why the first did not. A full path given (gh's Homebrew ones) passes the same rule. `stdin` goes to each. */
export function execProgram(name: string, args: string[], options: Parameters<typeof execFile>[2] & { avoid?: string[] }, done: Parameters<typeof execFile>[3], stdin?: string, beforeStart?: () => void) {
  const { avoid = [], ...exec } = options
  const tops = checkoutsOf([...new Set([fullPath(exec.cwd ?? '.'), ...(args[0] === '-C' && args[1] ? [fullPath(exec.cwd ?? '.', args[1])] : []), ...avoid])])
  const files = isAbsolute(name) ? [name].filter((f) => fits(f, tops)).values() : programs(name, pathOr((exec.env ?? process.env).PATH), [], tops)
  const env = envFor(tops, exec.env)
  const start = (failed?: Error): ReturnType<typeof execFile> | undefined => {
    const file = files.next().value
    if (!file) return void done(failed ?? Object.assign(new Error(`spawn ${name} ENOENT`), { code: 'ENOENT' }), '', '')
    try {
      beforeStart?.()
    } catch (e) {
      return void done(e as Error, '', '')
    }
    let child: ReturnType<typeof execFile>
    try {
      child = execFile(file, args, { ...exec, env }, (e, out, err) => (unstartable(e) ? start(failed ?? e) : done(e, out, err)))
    } catch (e) {
      // Node reports some of them (a bad executable format) by throwing.
      return unstartable(e as Error) ? start(failed ?? (e as Error)) : void done(e as Error, '', '')
    }
    if (stdin !== undefined) {
      child.stdin?.on('error', () => {}) // EPIPE when it exits first: the callback reports it
      child.stdin?.end(stdin)
    }
    return child
  }
  return start()
}

/** Makes the `kill` of a process just spawned `detached` end its whole group. The only place in Verdict that signals a group, and
 *  the number is always this child's own: never one from a list, a file or a program's output. A number that cannot be such a
 *  group (none, 0, 1, a fraction, ours) is refused and nothing is signalled, so it can become neither kill(0) nor kill(-1).
 *  On Windows, which has no such group, only the process itself ends. */
export function endsGroup(child: Pick<ReturnType<typeof spawn>, 'pid' | 'kill' | 'on'>) {
  if (WIN) return
  const group = child.pid
  if (group === undefined || !Number.isSafeInteger(group) || group <= 1 || group === process.pid) return void (child.kill = () => false)
  const alone = child.kill.bind(child)
  // A wrapper may go first, so its exit does not end this: a number stays the group's while a member lives. Once the
  // group is found empty (looked at on `exit`, and again before each signal after it) or refuses a signal, another program may get the
  // number: it is never signalled again.
  // shortcut: a group that empties after `exit`, while a process outside it holds the pipe, can have its number taken
  // by another group before the next look, for up to EXIT_GRACE_MS; a supervisor process that stays in the group closes it.
  let free = false
  let exited = false
  const look = () => {
    try {
      if (!free) process.kill(-group, 0)
    } catch {
      free = true // also when it may not be signalled: it may be another user's by now
    }
  }
  child.on('exit', () => ((exited = true), look()))
  child.on('close', () => (free = true))
  child.kill = (signal) => {
    if (exited) look()
    if (free) return alone(signal)
    try {
      return process.kill(-group, signal ?? 'SIGTERM')
    } catch {
      free = true // refused: as in look()
      return alone(signal)
    }
  }
}
/** spawn for an agent CLI chosen earlier (findCli, runnerFor), checked again as it starts: a link may point into the checkout
 *  by now. Its `kill` ends its whole process group: the CLI may be a wrapper (npm's is) with the real one as its child
 *  (endsGroup). PATH as programEnv gives it. Refused, nothing starts: a stand-in child fails at once with cli.inCheckout. */
export function spawnCli(command: string[], args: string[], o: { cwd?: string; checkout?: string }): ReturnType<typeof spawn> {
  const tops = checkoutsOf([o.cwd ?? '.', ...(o.checkout ? [o.checkout] : [])])
  let why = new Error(coded('cli.inCheckout', { cli: command[0] }))
  if (outsideProgram(command[0], tops))
    try {
      const child = spawn(command[0], [...command.slice(1), ...args], { stdio: ['pipe', 'pipe', 'pipe'], env: envFor(tops), detached: !WIN, ...(o.cwd ? { cwd: o.cwd } : {}) })
      endsGroup(child)
      return child
    } catch (e) {
      why = e as Error // some start errors are thrown (a bad executable format): reported like the others
    }
  const pipe = { setEncoding: () => pipe, on: () => pipe, write: () => true, end: () => pipe, destroy: () => pipe }
  const refused = { stdin: pipe, stdout: pipe, stderr: pipe, kill: () => true, on: (event: string, f: (e: Error) => void) => (event === 'error' && setTimeout(() => f(why)), refused) }
  return refused as unknown as ReturnType<typeof spawn>
}
/** Whether the agent CLI `file` starts at all, by the rule execProgram goes on to the next file by; it is ended as it starts. */
export const starts = (file: string, checkout?: string) =>
  new Promise<boolean>((ok) => {
    const child = spawnCli([file], ['--version'], { checkout })
    child.on('spawn', () => (child.kill('SIGKILL'), ok(true)))
    child.on('error', (e: Error) => ok(!unstartable(e)))
  })
/** `done` once an agent CLI has ended and all it wrote is read: at `close`. `exit` can come before the last output, when what
 *  still writes is a process a wrapper script left behind. One that holds the pipe open without ending gets EXIT_GRACE_MS
 *  from the exit, then it is ended and the pipes are closed here, so `close` always comes. */
const EXIT_GRACE_MS = 5000
export function onEnd(child: ReturnType<typeof spawn>, done: (code: number | null) => void) {
  let grace: ReturnType<typeof setTimeout> | undefined
  // setImmediate: output that waited behind a busy worker is read before the pipes go.
  child.on('exit', () => (grace = setTimeout(() => setImmediate(() => (child.kill(), child.stdout.destroy(), child.stderr.destroy())), EXIT_GRACE_MS)))
  child.on('close', (code) => (clearTimeout(grace), done(code)))
}

/** A branch, tag or commit as git names them (`feature/#12`, `a+b`, `feature/한글`, an emoji), safe as one argument: never an
 *  option or an exclusion (no leading `-` or `^`), no `@` or `@{-1}` (a place in history, not a name), no `..` range, no `ref:path`, spaces, globs or controls. Shell syntax
 *  (`;|<>$`, quotes) and characters that reorder the text around them stay refused, though git takes them. */
export const isSafeRef = (ref: unknown): ref is string =>
  typeof ref === 'string' && /^(?![-^~./]|@(?:$|\{))(?:[\w./~^@{}#+,&!%=()-]|[^\0-\x9f\u2028\u2029\p{Cs}\p{Bidi_Control}]){1,200}$/u.test(ref) && !ref.includes('..')

const C_ESC: Record<string, string> = { a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v', f: '\f', r: '\r' }
/** A path as git prints it: C-quoted with octal UTF-8 bytes when it has special characters
 *  (`"b/\\355\\225\\234.ts"`), else bare, with a TAB after it on `---`/`+++` lines when it has a space. */
export function gitPath(s: string, prefix = ''): string {
  const q = /^"((?:[^"\\]|\\.)*)"/.exec(s)
  const bytes: number[] = []
  for (const [seg, e] of q?.[1].matchAll(/\\([0-7]{3}|.)|[^\\]+/g) ?? []) bytes.push(...(e === undefined ? new TextEncoder().encode(seg) : [/^[0-7]/.test(e) ? parseInt(e, 8) : (C_ESC[e] ?? e).charCodeAt(0)]))
  const path = q ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(new Uint8Array(bytes)) : s.replace(/\t$/, '')
  return prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path
}
/** The new path on a `diff --git a/x b/x` line: the quoted last name, else the bare one when both sides
 *  match (a bare rename with spaces is ambiguous; its `rename to` line names it). */
function headerPath(rest: string): string {
  const q = /"(?:[^"\\]|\\.)*"$/.exec(rest)
  if (q) return gitPath(q[0], 'b/')
  const half = (rest.length - 1) / 2
  return rest.slice(half) === ` b/${rest.slice(2, half)}` ? rest.slice(2, half) : ''
}

export function parseUnifiedDiff(diff: string): ReviewFile[] {
  const files: ReviewFile[] = []
  let file: ReviewFile | undefined
  let hunk: Hunk | undefined
  let oldNo = 0
  let newNo = 0
  // Lines the hunk header still promises per side: diff.suppressBlankEmpty prints a blank context line as ''.
  let oldLeft = 0
  let newLeft = 0
  let oldPath = ''
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      // Listed here, so a file with no text hunks (binary, mode change, pure rename, empty) is kept too.
      files.push((file = { path: headerPath(raw.slice(11)), hunks: [] }))
      hunk = undefined
      oldPath = ''
      continue
    }
    if (!hunk || !(/^[ +\-\\]/.test(raw) || (raw === '' && oldLeft > 0 && newLeft > 0))) {
      if (raw.startsWith('--- ')) oldPath = gitPath(raw.slice(4), 'a/')
      else if (raw.startsWith('+++ ')) {
        const newPath = gitPath(raw.slice(4), 'b/')
        if (!file) files.push((file = { path: '', hunks: [] }))
        file.path = newPath === '/dev/null' ? oldPath : newPath
        if (newPath === '/dev/null') file.status = 'deleted'
        else if (oldPath === '/dev/null') file.status = 'added'
      } else if (file && raw.startsWith('new file mode ')) file.status = 'added'
      else if (file && raw.startsWith('deleted file mode ')) file.status = 'deleted'
      else if (file && raw.startsWith('Binary files ')) file.note = 'binary'
      else if (file && raw.startsWith('rename from ')) file.previousPath = gitPath(raw.slice(12))
      else if (file && raw.startsWith('rename to ')) file.path = gitPath(raw.slice(10))
      else {
        const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw)
        if (m && file) {
          oldNo = Number(m[1])
          newNo = Number(m[3])
          oldLeft = Number(m[2] ?? 1)
          newLeft = Number(m[4] ?? 1)
          hunk = { header: raw, lines: [] }
          file.hunks!.push(hunk)
        }
      }
      continue
    }
    if (raw.startsWith('\\')) continue // "\ No newline at end of file"
    const text = raw.slice(1)
    let line: DiffLine
    if (raw[0] === '+') line = { type: 'add', newNo: newNo++, text }
    else if (raw[0] === '-') line = { type: 'del', oldNo: oldNo++, text }
    else line = { type: 'ctx', oldNo: oldNo++, newNo: newNo++, text }
    if (line.type !== 'add') oldLeft--
    if (line.type !== 'del') newLeft--
    hunk.lines.push(line)
  }
  // A type change (file ↔ symlink) is a deleted and an added patch on one path: one file, both sides in one hunk.
  const one: ReviewFile[] = []
  for (const f of files) {
    const prev = one.at(-1)
    if (!(f.path && prev?.path === f.path && prev.status === 'deleted' && f.status === 'added')) {
      one.push(f)
      continue
    }
    const lines = [...prev.hunks!, ...f.hunks!].flatMap((h) => h.lines)
    const dels = lines.filter((l) => l.type === 'del').length
    const adds = lines.length - dels
    one[one.length - 1] = { path: f.path, hunks: lines.length ? [{ header: `@@ -${dels ? 1 : 0},${dels} +${adds ? 1 : 0},${adds} @@`, lines }] : [] }
  }
  // git names an added or deleted file as such, so one without a status is on both sides.
  return one.filter((f) => f.path).map(bothSides)
}

/** One file's text at a ref (`git show ref:path`), or at the merge base for `base...head` (the old side
 *  gitDiff shows); rejects when the file is not there. */
export const gitShow = (cwd: string, ref: string, path: string) =>
  gitFileAt(cwd, ref, path).then((file) => file.text)

/** A file's bytes at a ref, as gitFileAt names it: null when it is larger than `max`, `link` when it is one. */
export async function gitBytesAt(cwd: string, ref: string, path: string, max: number, signal?: AbortSignal): Promise<Uint8Array | 'link' | null> {
  const entry = await run(cwd, ['ls-tree', '-l', '-z', '--full-tree', await commitAt(cwd, ref, path, signal), '--', literal(path)], [0], signal)
  const [, mode, sha, size] = /^(\d+) blob ([0-9a-f]+) +(\d+)\t/.exec(entry) ?? []
  if (!mode) throw new Error(coded('git.noPath', { path, ref }))
  if (mode === '120000') return 'link'
  if (Number(size) > max) return null
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => execProgram('git', ['-C', cwd, 'cat-file', 'blob', sha!], { maxBuffer: max, encoding: 'buffer', signal }, (error, out) => error ? reject(error) : resolve(out as unknown as Uint8Array)))
}
/** The folder that all worktrees of a repository share. */
export const commonDir = async (cwd: string, signal?: AbortSignal) => realpathSync.native((await run(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir'], [0], signal)).trim())
/** The two sides of a local review as commits, which stay what they are while its branches move on. A base that has no commit stays as it was. */
export async function pinned(cwd: string, { base, head }: { base: string; head: string }, signal?: AbortSignal): Promise<{ base: string; head: string }> {
  if (!isSafeRef(head)) throw new Error('ref must be a plain git ref')
  const at = (await run(cwd, ['rev-parse', '--verify', `${head}^{commit}`], [0], signal)).trim()
  const from = await commitAt(cwd, `${base.split('...')[0]}...${at}`, '.', signal).catch(() => base)
  signal?.throwIfAborted()
  return { base: from, head: at }
}
async function commitAt(cwd: string, ref: string, path: string, signal?: AbortSignal) {
  const refs = ref.split('...')
  if (refs.length > 2 || !refs.every(isSafeRef)) throw new Error('ref must be a plain git ref')
  if (!isTreePath(path)) throw new Error('path must be inside the repository')
  return refs.length === 2 ? (await run(cwd, ['merge-base', ...refs], [0], signal)).trim() : ref
}

/** `resolveSuffix`: where nothing has that exact path, the one file whose path ends with it, or all of them as `matches`. */
export async function gitFileAt(cwd: string, ref: string, path: string, resolveSuffix = false): Promise<CitedFile> {
  const at = await commitAt(cwd, ref, path)
  const { error, text } = await new Promise<{ error: Error | null; text: string }>((resolve) => execProgram('git', ['-C', cwd, 'cat-file', 'blob', `${at}:${path}`], { maxBuffer: 8 * 1024 * 1024 }, (error, text) => resolve({ error, text })))
  if (!error) return { path, text }
  // Not at that commit (an added file's base, a deleted file's head) has its own code; anything else is git failing.
  const listed = await run(cwd, ['ls-tree', '-z', at, '--', literal(path)]).catch(() => undefined)
  const isDir = listed?.startsWith('040000 tree ')
  if (resolveSuffix && (listed === '' || isDir)) {
    const tree = await run(cwd, ['ls-tree', '-r', '-z', '--full-tree', at])
    const matches = tree.split('\0').flatMap((item) => {
      const tab = item.indexOf('\t')
      return /^\d+ blob /.test(item) && item.endsWith('/' + path) ? [item.slice(tab + 1)] : []
    })
    if (matches.length === 1) return gitFileAt(cwd, at, matches[0])
    if (!matches.length) throw new Error(coded('cited.none', { path }))
    return { path, text: '', matches }
  }
  if (isDir || listed?.startsWith('160000 commit ')) throw new Error(coded('git.notFile', { path })) // a folder, or a submodule
  throw new Error(listed === '' ? coded('git.noPath', { path, ref }) : `git cat-file failed: ${error.message}`)
}

/** A file at the repository's top on the newest of `refs` that exist here (nothing is fetched). Null when none does, undefined
 *  where the commit has nothing of that name, '' for a link or a folder. */
export async function smallFileAtTip(cwd: string, refs: string[], path: string, max: number): Promise<string | undefined | null | 'tooLarge'> {
  const found = await Promise.all(refs.filter(isSafeRef).map((ref) => run(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).then((sha) => sha.trim(), () => '')))
  const tips = found.filter(Boolean)
  if (!tips.length) return null
  // The newest by date: a branch or remote-tracking ref left behind loses.
  const tip = (await run(cwd, ['rev-list', '--no-walk=sorted', '-1', ...tips])).trim()
  const entry = await run(cwd, ['ls-tree', '-l', '-z', '--full-tree', tip, '--', literal(path)])
  if (!entry) return
  const [, blob, size] = /^100\d{3} blob ([0-9a-f]+) +(\d+)\t/.exec(entry) ?? []
  if (!blob) return ''
  return Number(size) > max ? 'tooLarge' : run(cwd, ['cat-file', 'blob', blob])
}

/** The branch's own changes: from the merge base, so commits that landed on base since are not shown as reverted. Past run's 16 MiB
 *  the largest files are `missing` their lines, always the same ones for the same commits. */
export function gitDiff(cwd: string, base: string, head: string): Promise<ReviewFile[]> {
  if (!isSafeRef(base) || !isSafeRef(head)) return Promise.reject(new Error('base and head must be plain git refs'))
  const span = [`${base}...${head}`]
  return run(cwd, [...DIFF, '-U3', ...span, '--']).then(parseUnifiedDiff, (e: Error) =>
    tooMuch(e) ? fileByFile(cwd, '-U3', span, ({ path, previousPath, status, binary }) => ({ path, ...(previousPath ? { previousPath } : {}), ...(status ? { status } : {}), hunks: [], note: binary ? 'binary' : 'missing' }), MOST) : Promise.reject(e))
}

/** `git diff` as parseUnifiedDiff reads it, whatever the user's color, external tool, text converter, prefix or rename
 *  settings (`-M`: diff.renames=copies would print a copy as a header with no lines, so it shows as an added file).
 *  A converter (textconv) may decrypt, and the review file and the agents would hold that text; diff.submodule=diff runs
 *  a nested diff that does not pass --no-textconv on. */
export const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--submodule=short', '--src-prefix=a/', '--dst-prefix=b/', '-M']
/** What one git may print. */
const MOST = 16 * 1024 * 1024
const tooMuch = (e: Error) => /maxBuffer/.test(e.message)
/** `git -C cwd …`, paths always from the repo's top (the config, not --no-relative: git before 2.28 refuses that); rejects on an exit code not in `ok`, and starts nothing once `signal` has ended. */
export const run = (cwd: string, args: string[], ok = [0], signal?: AbortSignal) =>
  new Promise<string>((resolve, reject) => {
    signal?.throwIfAborted()
    execProgram('git', ['-C', cwd, '-c', 'diff.relative=false', ...args], { maxBuffer: MOST, signal }, (error, stdout) => {
      const code = (error as { code?: unknown } | null)?.code
      if (error && (typeof code !== 'number' || !ok.includes(code))) reject(new Error(`git ${args[0]} failed: ${error.message}`))
      else resolve(stdout)
    })
  })

/** How long a fetch is waited for, counted from the press or read it is for: under the editor's own 120 s, so the person reads
 *  why, and nothing is made from a fetch that ends after they were told. */
export const FETCH_MS = 100_000
/** What is left of the time until `until`. */
export const timeLeft = (until: number) => Math.max(1, until - Date.now())
export const tooLate = (command: string) => new Error(coded('gh.late', { command }))
const SILENT_MS = 90_000
const FETCH_MOST_MS = 30 * 60_000
const PROGRESS = /^(remote: )?[A-Z][a-z ]+: +\d+(%|, done)/
const fetches = new Map<string, Promise<string>>()
/** `git fetch …args`, waited for `ms`. One that still brings data then goes on by itself, as git keeps nothing of one that is
 *  ended: the same fetch asked again waits for it, or finds its commits. One that says nothing for SILENT_MS is ended: with
 *  --progress git talks while data moves, over HTTP and SSH alike.
 *  shortcut: ends git, not its ssh or git-remote-http, which waits on the dead connection; end the group if they pile up. When the first git in PATH
 *  cannot start, the next one is not listened to: it gets SILENT_MS in all. */
export function gitFetch(cwd: string, args: string[], ms = FETCH_MS): Promise<string> {
  const key = JSON.stringify([cwd, args])
  let going = fetches.get(key)
  if (!going) {
    going = new Promise((resolve, reject) => {
      const silent = new AbortController()
      const listen = () => setTimeout(() => silent.abort(), SILENT_MS)
      let timer = listen()
      const child = execProgram('git', ['fetch', '--progress', ...args], { cwd, timeout: FETCH_MOST_MS, signal: silent.signal }, (error, out, err) => {
        clearTimeout(timer)
        if (!error) return resolve(out)
        if (silent.signal.aborted || (error as { killed?: boolean }).killed) return reject(tooLate('git fetch'))
        reject(new Error(String(err).split(/[\r\n]+/).filter((line) => line.trim() && !PROGRESS.test(line)).join('\n') || error.message))
      })
      child?.stderr?.on('data', () => (clearTimeout(timer), (timer = listen())))
    })
    fetches.set(key, going)
    const end = () => void fetches.delete(key)
    going.then(end, end)
  }
  const fetch = going
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(coded('gh.fetching'))), ms)
    fetch.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

/** A pathspec naming exactly this file: `src/[id]/page.ts` is not a glob. From the repo's top, as review paths are. */
export const literal = (path: string) => `:(top,literal)${path}`

/** The repo's top folder, where review paths start (a workspace may be a folder below it); `cwd` outside a repository. */
export const gitTop = (cwd: string) => run(cwd, ['rev-parse', '--show-toplevel']).then((x) => x.replace(/\r?\n$/, ''), () => cwd)

/** The workspace's folder below the repo's top as git writes it (`packages/app/`), '' at the top or outside a repository. */
export const gitPrefix = (cwd: string) => run(cwd, ['rev-parse', '--show-prefix']).then((x) => x.replace(/\r?\n$/, ''), () => '')
/** A path an agent gave, from the repo's top, as reviews hold every path: one that names nothing there (on disk or in
 *  `refs`) but does in the workspace below it was meant from the workspace. One lookup per path. */
export async function topPaths(cwd: string, refs: string[] = []): Promise<(path: string) => Promise<string>> {
  const [top, prefix] = await Promise.all([gitTop(cwd), gitPrefix(cwd)])
  const there = async (path: string) => {
    if (await lstat(join(top, path)).then(() => true, () => false)) return true
    for (const ref of refs) if (await run(top, ['cat-file', '-e', `${ref}:${path}`]).then(() => true, () => false)) return true
    return false
  }
  const find = async (path: string) => (prefix && isRepoPath(path) && !path.startsWith(prefix) && !(await there(path)) && (await there(prefix + path)) ? prefix + path : path)
  const seen = new Map<string, Promise<string>>()
  return (path) => seen.get(path) ?? seen.set(path, find(path)).get(path)!
}
/** The way back, for opening it: a review's path from the workspace's folder; undefined when the file is outside it. */
export async function workspacePath(cwd: string, path: string): Promise<string | undefined> {
  // toTop first: an older review may hold a path from the workspace (a guide's ref).
  const [prefix, toTop] = await Promise.all([gitPrefix(cwd), topPaths(cwd)])
  const at = await toTop(path)
  return at.startsWith(prefix) ? at.slice(prefix.length) : undefined
}

/** An uncommitted fix: HEAD's sha and the working tree's diff of `path` against it (an untracked file as all new). */
export async function gitWorkingDiff(cwd: string, path: string): Promise<{ base: string; files: ReviewFile[] }> {
  if (!isRepoPath(path)) throw new Error('path must be inside the repository')
  const base = (await run(cwd, ['rev-parse', 'HEAD'])).trim()
  let out = await run(cwd, [...DIFF, '-U3', 'HEAD', '--', literal(path)])
  if (!out.trim() && (await run(cwd, ['ls-files', '--others', '--exclude-standard', '--', literal(path)])).trim())
    // `./`: --no-index reads a file named `-` as standard input, even after `--`; its header then names `./path`.
    out = await run(await gitTop(cwd), [...DIFF, '-U3', '--no-index', '--', '/dev/null', `./${path}`], [0, 1]) // 1 = differs
  return { base, files: parseUnifiedDiff(out).map((f) => (f.path.startsWith('./') ? { ...f, path: f.path.slice(2) } : f)) }
}

/** The working tree as a commit, for "마지막으로 본 이후": `git stash create` writes the commit object only
 *  (no ref, the working tree and the stash list stay as they are); a clean tree gives HEAD. Untracked
 *  files are not in it. */
export async function gitSnapshot(cwd: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-index-'))
  try {
    // On a copy of the index: git locks the one it reads, and an agent's `git add` or commit at that moment would fail.
    const index = join(dir, 'index')
    const copy = async () => {
      const from = fullPath(cwd, lineOf(await run(cwd, ['rev-parse', '--git-path', 'index'])))
      // With its time: git reads a file again only when it is as new as the index, so a newer copy would hide an edit of the same second and length.
      const time = new Date((await stat(from)).mtimeMs)
      await writeFile(index, await readFile(from))
      await utimes(index, time, time)
      return { ...process.env, GIT_INDEX_FILE: index }
    }
    const own = await copy().catch(() => undefined)
    const stash = await new Promise<string>((ok, no) => execProgram('git', ['-C', cwd, 'stash', 'create'], { env: own }, (e, out) => (e ? no(new Error(`git stash failed: ${e.message}`)) : ok(String(out).trim()))))
    return stash || (await run(cwd, ['rev-parse', 'HEAD'])).trim()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** The commit HEAD names, or '' outside a repository. */
/** The one line git printed, only its end cut: a ref may end in a no-break space, which trim() takes. */
export const lineOf = (out: string) => out.replace(/\r?\n$/, '')
export const gitHead = (cwd: string) => run(cwd, ['rev-parse', 'HEAD']).then((x) => x.trim(), () => '')

type Cut = { path: string; previousPath?: string; status?: 'added' | 'deleted'; adds: number; dels: number; binary?: true; blob: string; size: number }
/** The files of `git diff <span>`, each read alone, six at a time and the smallest first: for a diff over run's 16 MiB. A file too
 *  large alone, one whose path cannot be asked for again (bytes that are not UTF-8 read as U+FFFD), and one that
 *  does not fit in `most` with those kept before it, are what `cut` makes of them. */
async function fileByFile(cwd: string, context: '-U0' | '-U3', span: string[], cut: (f: Cut) => ReviewFile | Promise<ReviewFile>, most = Infinity): Promise<ReviewFile[]> {
  // --raw -z: `:mode mode old new M\0path\0` per file (a rename or copy: two paths); then, in the same order,
  // --numstat -z: `adds\tdels\tpath\0`, or `adds\tdels\t\0old\0new\0` for a rename; `-` counts for a binary file.
  const out = (await run(cwd, [...DIFF, '--raw', '--no-abbrev', '--numstat', '-z', ...span, '--'])).split('\0')
  const raw: { old: string; blob: string; kind: string }[] = []
  let i = 0
  for (let m; (m = /^:\d+ \d+ (\w+) (\w+) (\w)/.exec(out[i]!)); i += /[RC]/.test(m[3]!) ? 3 : 2) raw.push({ old: m[1]!, blob: m[2]!, kind: m[3]! })
  // By bytes, not lines: a bundle of megabytes may be one line. An id that names no blob here (none on that side, a submodule) counts 0.
  const sizes = (await new Promise<string>((ok, no) => execProgram('git', ['-C', cwd, 'cat-file', '--batch-check=%(objectsize)'], { maxBuffer: MOST }, (e, text) => (e ? no(e) : ok(String(text))), raw.map((r) => `${r.old}\n${r.blob}\n`).join('')))).split('\n').map((x) => Number(x) || 0)
  const all: Cut[] = []
  for (; i < out.length - 1; i++) {
    const [adds, dels, ...name] = out[i]!.split('\t')
    const [path, previousPath] = name.join('\t') ? [name.join('\t')] : [out[i + 2]!, out[i + 1]!]
    if (previousPath !== undefined) i += 2
    const n = all.length
    const { blob, kind } = raw[n]!
    all.push({ path, ...(previousPath !== undefined ? { previousPath } : {}), ...(kind === 'A' ? { status: 'added' as const } : kind === 'D' ? { status: 'deleted' as const } : {}), adds: Number(adds) || 0, dels: Number(dels) || 0, ...(adds === '-' ? { binary: true as const } : {}), blob, size: sizes[2 * n]! + sizes[2 * n + 1]! })
  }
  const read = ({ path, previousPath }: Cut) => {
    const paths = [...(previousPath !== undefined ? [previousPath] : []), path]
    return paths.some((p) => p.includes('\ufffd')) ? undefined : run(cwd, [...DIFF, context, ...span, '--', ...paths.map(literal)]).catch((e: Error) => (tooMuch(e) ? undefined : Promise.reject(e)))
  }
  const files = new Map<Cut, ReviewFile[]>()
  const order = [...all].sort((a, b) => a.size - b.size)
  let left = most
  for (let n = 0; n < order.length; n += 6) {
    const some = order.slice(n, n + 6)
    const texts = await Promise.all(some.map(read))
    for (const [k, f] of some.entries()) {
      const text = texts[k] !== undefined && texts[k].length <= left ? texts[k] : undefined
      left -= text?.length ?? 0
      // A literal pathspec also matches what is below it (`config` turned into `config/default.json`): that is its own record.
      const mine = text === undefined ? [] : parseUnifiedDiff(text).filter((x) => x.path === f.path && (x.previousPath ?? x.path) === (f.previousPath ?? f.path))
      files.set(f, mine.length ? mine : [await cut(f)])
    }
  }
  return all.flatMap((f) => files.get(f)!)
}

/** What changed since `snap` in the working tree, or up to the later snapshot `to` (tracked files), as hunks without
 *  context. Past run's 16 MiB the files are read one by one (fileByFile); one that is cut is listed with its sizes and its new
 *  content's id, no lines (as capFiles cuts). */
export async function gitChangedSince(cwd: string, snap: string, to?: string): Promise<ReviewFile[]> {
  if (![snap, to ?? snap].every((c) => /^[0-9a-f]{7,64}$/.test(c))) throw new Error('snap must be a commit sha')
  const all = await run(cwd, [...DIFF, '-U0', snap, ...(to ? [to] : []), '--']).catch((e: Error) => (tooMuch(e) ? undefined : Promise.reject(e)))
  if (all !== undefined) return parseUnifiedDiff(all)
  // Between two commits git names each new blob itself, so no path has to be asked for again to tell one content from another.
  // Without a snapshot (an unmerged index) it is the working tree's.
  const end = to ?? (await gitSnapshot(cwd).catch(() => undefined))
  const top = end ? cwd : await gitTop(cwd)
  // The new side's blob: a rebuild with the same line counts is a new change, not the one seen.
  const id = (f: Cut) => (end ? f.blob.slice(0, 12) : run(top, ['hash-object', '--', f.path]).then((x) => x.trim().slice(0, 12), () => ''))
  return fileByFile(cwd, '-U0', [snap, ...(end ? [end] : [])], async (f) => ({ path: f.path, ...(f.previousPath ? { previousPath: f.previousPath } : {}), hunks: [{ header: `@@ -1,${f.dels} +1,${f.adds} @@ ${await id(f)}`, lines: [] }] }))
}
