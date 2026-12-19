/** `git diff base..head` → review files. Node only: used by the worker and the MCP server, never the editor. */
import { execFile } from 'node:child_process'
import { isRepoPath, type DiffLine, type Hunk, type ReviewFile } from './format'

/** A branch, tag or commit: starts alnum (so never an option), no `..` ranges, no spaces. */
export const isSafeRef = (ref: unknown): ref is string =>
  typeof ref === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/~^@{}-]{0,199}$/.test(ref) && !ref.includes('..')

const C_ESC: Record<string, string> = { a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v', f: '\f', r: '\r' }
/** A path as git prints it: C-quoted with octal UTF-8 bytes when it has special characters
 *  (`"b/\\355\\225\\234.ts"`), else bare, with a TAB after it on `---`/`+++` lines when it has a space. */
function gitPath(s: string, prefix = ''): string {
  const q = /^"((?:[^"\\]|\\.)*)"/.exec(s)
  const bytes: number[] = []
  for (const [seg, e] of q?.[1].matchAll(/\\([0-7]{3}|.)|[^\\]+/g) ?? []) bytes.push(...(e === undefined ? new TextEncoder().encode(seg) : [/^[0-7]/.test(e) ? parseInt(e, 8) : (C_ESC[e] ?? e).charCodeAt(0)]))
  const path = q ? new TextDecoder().decode(new Uint8Array(bytes)) : s.replace(/\t$/, '')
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
  let oldPath = ''
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      // Listed here, so a file with no text hunks (binary, mode change, pure rename, empty) is kept too.
      files.push((file = { path: headerPath(raw.slice(11)), hunks: [] }))
      hunk = undefined
      oldPath = ''
      continue
    }
    if (!hunk || !/^[ +\-\\]/.test(raw)) {
      if (raw.startsWith('--- ')) oldPath = gitPath(raw.slice(4), 'a/')
      else if (raw.startsWith('+++ ')) {
        const newPath = gitPath(raw.slice(4), 'b/')
        if (!file) files.push((file = { path: '', hunks: [] }))
        file.path = newPath === '/dev/null' ? oldPath : newPath
        if (newPath === '/dev/null') file.status = 'deleted'
        else if (oldPath === '/dev/null') file.status = 'added'
      } else if (file && raw.startsWith('new file mode ')) file.status = 'added'
      else if (file && raw.startsWith('deleted file mode ')) file.status = 'deleted'
      else if (file && raw.startsWith('rename from ')) file.previousPath = gitPath(raw.slice(12))
      else if (file && raw.startsWith('rename to ')) file.path = gitPath(raw.slice(10))
      else {
        const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
        if (m && file) {
          oldNo = Number(m[1])
          newNo = Number(m[2])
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
    hunk.lines.push(line)
  }
  return files.filter((f) => f.path)
}

/** One file's text at a ref (`git show ref:path`); rejects when the file is not there. */
export function gitShow(cwd: string, ref: string, path: string): Promise<string> {
  if (!isSafeRef(ref)) return Promise.reject(new Error('ref must be a plain git ref'))
  if (!isRepoPath(path)) return Promise.reject(new Error('path must be inside the repository'))
  return new Promise((resolve, reject) =>
    execFile('git', ['-C', cwd, 'show', `${ref}:${path}`], { maxBuffer: 8 * 1024 * 1024 }, (error, stdout) =>
      error ? reject(new Error(`${path} is not in ${ref}`)) : resolve(stdout)
    )
  )
}

export function gitDiff(cwd: string, base: string, head: string): Promise<ReviewFile[]> {
  if (!isSafeRef(base) || !isSafeRef(head)) return Promise.reject(new Error('base and head must be plain git refs'))
  return new Promise((resolve, reject) =>
    execFile(
      'git',
      ['-C', cwd, 'diff', '--no-color', '--no-ext-diff', '-U3', `${base}..${head}`, '--'],
      { maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => (error ? reject(new Error(`git diff failed: ${error.message}`)) : resolve(parseUnifiedDiff(stdout)))
    )
  )
}

/** `git -C cwd …`; rejects on an exit code not in `ok`. */
export const run = (cwd: string, args: string[], ok = [0]) =>
  new Promise<string>((resolve, reject) =>
    execFile('git', ['-C', cwd, ...args], { maxBuffer: 16 * 1024 * 1024 }, (error, stdout) =>
      error && !ok.includes(Number((error as { code?: unknown }).code)) ? reject(new Error(`git ${args[0]} failed: ${error.message}`)) : resolve(stdout)
    )
  )

/** An uncommitted fix: HEAD's sha and the working tree's diff of `path` against it (an untracked file as all new). */
export async function gitWorkingDiff(cwd: string, path: string): Promise<{ base: string; files: ReviewFile[] }> {
  if (!isRepoPath(path)) throw new Error('path must be inside the repository')
  const base = (await run(cwd, ['rev-parse', 'HEAD'])).trim()
  let out = await run(cwd, ['diff', '--no-color', '--no-ext-diff', '-U3', 'HEAD', '--', path])
  if (!out.trim() && (await run(cwd, ['ls-files', '--others', '--exclude-standard', '--', path])).trim())
    out = await run(cwd, ['diff', '--no-color', '--no-ext-diff', '-U3', '--no-index', '--', '/dev/null', path], [0, 1]) // 1 = differs
  return { base, files: parseUnifiedDiff(out) }
}

/** The working tree as a commit, for "마지막으로 본 이후": `git stash create` writes the commit object only
 *  (no ref, the working tree and the stash list stay as they are); a clean tree gives HEAD. Untracked
 *  files are not in it. */
export async function gitSnapshot(cwd: string): Promise<string> {
  const stash = (await run(cwd, ['stash', 'create'])).trim()
  return stash || (await run(cwd, ['rev-parse', 'HEAD'])).trim()
}

/** The commit HEAD names, or '' outside a repository. */
export const gitHead = (cwd: string) => run(cwd, ['rev-parse', 'HEAD']).then((x) => x.trim(), () => '')

/** What changed in the working tree since `snap` (tracked files), as hunks without context. */
export async function gitChangedSince(cwd: string, snap: string): Promise<ReviewFile[]> {
  if (!/^[0-9a-f]{7,64}$/.test(snap)) throw new Error('snap must be a commit sha')
  return parseUnifiedDiff(await run(cwd, ['diff', '--no-color', '--no-ext-diff', '-U0', snap, '--']))
}

/** `gh pr checks <head>` in the workspace: GitHub's checks on the PR for that branch. `gh` is looked for on
 *  PATH, then where Homebrew puts it (Orca started from the Dock has a short PATH). */
export async function ghPrChecks(cwd: string, head: string): Promise<{ available: boolean; reason?: 'noGh' | 'noPr'; json?: string }> {
  if (!isSafeRef(head)) return { available: false, reason: 'noPr' }
  for (const gh of ['gh', '/opt/homebrew/bin/gh', '/usr/local/bin/gh']) {
    const r = await new Promise<{ missing?: boolean; out: string; code: number }>((resolve) =>
      execFile(gh, ['pr', 'checks', head, '--json', 'name,bucket,link'], { cwd, maxBuffer: 4 * 1024 * 1024, timeout: 20_000 }, (error, stdout) => {
        const code = (error as { code?: unknown } | null)?.code
        resolve({ missing: code === 'ENOENT', out: stdout, code: typeof code === 'number' ? code : error ? -1 : 0 })
      })
    )
    if (r.missing) continue
    // 8 = some checks are still running; 1 with JSON = some failed; 1 without = no PR for the branch.
    return r.out.trim().startsWith('[') ? { available: true, json: r.out } : { available: false, reason: 'noPr' }
  }
  return { available: false, reason: 'noGh' }
}
