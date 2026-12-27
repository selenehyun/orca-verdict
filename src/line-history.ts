// The commits that changed the selected lines, newest first (editor/line-history.tsx). Read only: `git log -L` in the review's clone,
// which follows the lines and the file's renames, else GitHub's blame, which knows the last commit of each line only.
import type { OrcaWorkerApi } from 'orca/worker'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { type Hunk, isLineNo, isRepoSlug, isTreePath } from './format'
import { execProgram, gitTop, isSafeRef, parseUnifiedDiff, run } from './git'
import { ghExec, githubCom, type GitHub, listThreads, mergeBaseOf, patchHunks } from './github'
import { partsOf, repoOfRemote } from './gh-model'
import { coded } from './i18n'
import type { HistoryAnswer, HistoryAsk, HistoryPull, HistoryRow } from './protocol'

/** Commits in one answer; the person asks for the next ones. */
const PAGE = 10
/** One search in the clone: a long history of a big file can take this long. */
const GIT_MS = 20_000
const GH_MS = 20_000
/** A live row past this waits for the answer, which crosses in parts. */
const LIVE_MAX = 40_000

type Repo = { owner: string; repo: string }
type RawPull = { number: number; title: string; url: string; mergedAt: string | null }
const PULLS = 'associatedPullRequests(first: 5) { nodes { number title url mergedAt } }'
/** The merged PR a commit came with. */
function pullOf({ owner, repo }: Repo, pulls?: { nodes: RawPull[] } | null): HistoryPull | undefined {
  const p = pulls?.nodes.find((x) => x.mergedAt && x.url.toLowerCase() === `https://github.com/${owner}/${repo}/pull/${x.number}`.toLowerCase())
  return p && { number: p.number, title: p.title, url: p.url }
}

/** `git log -L`: each commit starts with \x01, which no line of a patch does. */
export function parseLog(text: string): HistoryRow[] {
  return `\n${text}`.split('\n\x01').slice(1).map((entry) => {
    const end = entry.indexOf('\n')
    const [sha = '', author = '', date = '', subject = ''] = (end < 0 ? entry : entry.slice(0, end)).split('\0')
    const file = end < 0 ? undefined : parseUnifiedDiff(entry.slice(end + 1))[0]
    return { sha, author, date, subject, path: file?.path ?? '', hunks: file?.hunks ?? [] }
  })
}

/** The commit a side is read at: `a...b` is their merge base. Undefined: this clone does not have it. */
async function commitOf(top: string, ref: string): Promise<string | undefined> {
  const refs = ref.split('...')
  const sha = await (refs.length === 2 ? run(top, ['merge-base', ...refs]) : run(top, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])).catch(() => '')
  return sha.trim() || undefined
}

async function fromClone(top: string, { path, line, endLine, skip = 0 }: HistoryAsk, revs: string[], signal: AbortSignal, live: (rows: HistoryRow[]) => void): Promise<HistoryAnswer> {
  // A shallow clone's last commits have no parents in it: git shows every line as theirs.
  const edge = new Set((await run(top, ['rev-parse', '--git-path', 'shallow']).then((at) => readFile(resolve(top, at.trim()), 'utf8')).catch(() => '')).split('\n').filter(Boolean))
  const known = (rows: HistoryRow[]) => rows.filter((r) => !edge.has(r.sha))
  let out = ''
  let told = 0
  const { rows, cut } = await new Promise<{ rows: HistoryRow[]; cut: boolean }>((done, fail) => {
    const child = execProgram('git', ['-C', top, '-c', 'diff.relative=false', 'log', `-L${line},${endLine}:${path}`, '--format=%x01%H%x00%an%x00%aI%x00%s', '-M', '--no-color', '--no-ext-diff', '--no-textconv', '--no-show-signature', '--src-prefix=a/', '--dst-prefix=b/', `--skip=${skip}`, '-n', String(PAGE + 1), ...revs], { timeout: GIT_MS, signal, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (signal.aborted) return fail(signal.reason as Error)
      const rows = parseLog(String(stdout))
      // Ended early: its last commit may be cut short.
      if (error && !(error as { killed?: boolean }).killed) return fail(new Error(error.message))
      done(error ? { rows: rows.slice(0, -1).slice(0, PAGE), cut: true } : { rows, cut: false })
    })
    child?.stdout?.on('data', (chunk: string) => {
      out += chunk
      // The last one may not be whole yet.
      const rows = known(parseLog(out).slice(0, -1)).slice(0, PAGE)
      if (rows.length > told) live(rows.slice(told)), told = rows.length
    })
  })
  return { rows: known(rows.slice(0, PAGE)), ...(cut ? { cut: true, next: skip + rows.length } : rows.length > PAGE ? { next: skip + PAGE } : {}), ...(rows.some((r) => edge.has(r.sha)) ? { older: 'shallow' } : {}) }
}

/** The PRs of those commits, in one request. A commit GitHub does not have is no failure. */
async function pullsOf(gh: GitHub, at: Repo, rows: HistoryRow[]): Promise<HistoryRow[]> {
  if (!rows.length) return rows
  const { repository } = await gh.graphql<{ repository: Record<string, { associatedPullRequests?: { nodes: RawPull[] } } | null> }>(
    `query($owner: String!, $repo: String!) { repository(owner: $owner, name: $repo) { ${rows.map((r, i) => `c${i}: object(oid: "${r.sha}") { ... on Commit { ${PULLS} } }`).join(' ')} } }`, at, { noWait: true })
  return rows.map((r, i) => {
    const pull = pullOf(at, repository[`c${i}`]?.associatedPullRequests)
    return pull ? { ...r, pull } : r
  })
}

/** Without the PRs: asked for with every range of a long file, GitHub gives up after 10 s (HTTP 502). */
async function fromGitHub(gh: GitHub, at: Repo, { path, line, endLine }: HistoryAsk, sha: string): Promise<HistoryRow[]> {
  type Blame = { startingLine: number; endingLine: number; commit: { oid: string; messageHeadline: string; authoredDate: string; author: { name: string | null } | null } }
  const { repository: { object } } = await gh.graphql<{ repository: { object: { blame: { ranges: Blame[] }; file: { object: { text?: string | null } | null } | null } | null } }>(
    `query($owner: String!, $repo: String!, $sha: GitObjectID!, $path: String!) { repository(owner: $owner, name: $repo) { object(oid: $sha) { ... on Commit { file(path: $path) { object { ... on Blob { text } } } blame(path: $path) { ranges { startingLine endingLine commit { oid messageHeadline authoredDate author { name } } } } } } } }`, { ...at, sha, path }, { noWait: true })
  if (!object) throw new Error(coded('git.noPath', { path, ref: sha }))
  const text = object.file?.object?.text?.split('\n') ?? []
  const rows = new Map<string, HistoryRow & { lines: string[] }>()
  for (const { startingLine, endingLine, commit: c } of object.blame.ranges) {
    const [from, to] = [Math.max(startingLine, line), Math.min(endingLine, endLine)]
    if (from > to) continue
    const row = rows.get(c.oid) ?? { sha: c.oid, author: c.author?.name ?? '', date: c.authoredDate, subject: c.messageHeadline, path, lines: [] }
    row.lines.push(...text.slice(from - 1, to))
    rows.set(c.oid, row)
  }
  return [...rows.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
}

/** The hunks of a commit that wrote those lines, in `path` or, renamed since, in the file that has most of them. */
export function hunksWith(files: { filename: string; patch?: string }[], path: string, lines: string[]): Hunk[] {
  const wanted = new Set(lines.filter((l) => l.trim()))
  const read = files.flatMap((f) => {
    const hunks = patchHunks(f.patch ?? '')
    const has = (h: Hunk) => h.lines.filter((l) => l.type === 'add' && wanted.has(l.text)).length
    const own = hunks.filter(has)
    return own.length ? [{ hunks: own, same: f.filename === path, n: own.reduce((n, h) => n + has(h), 0) }] : []
  })
  return read.sort((a, b) => Number(b.same) - Number(a.same) || b.n - a.n)[0]?.hunks ?? []
}

export function historyRequests(orca: OrcaWorkerApi, tabWs: (panel: string, file?: boolean) => Promise<{ path: string }>, life: AbortSignal) {
  const github = (at: unknown): Repo | undefined => {
    const { owner, repo } = (at ?? {}) as Partial<Repo>
    if (owner === undefined) return undefined
    if (!isRepoSlug(owner, repo!)) throw new Error(coded('gh.err.invalid', { detail: 'expected a GitHub repository' }))
    return { owner, repo: repo! }
  }
  const topOf = (panel: string, needed: boolean) => tabWs(panel, needed).then((ws) => gitTop(ws.path), (e: unknown) => needed ? Promise.reject(e) : undefined)
  /** The review's repository on GitHub: its PR's, else where its clone comes from. */
  const repoAt = async (at: Repo | undefined, top: string | undefined) => {
    const [owner, repo] = at ? [] : (top && repoOfRemote(await run(top, ['remote', 'get-url', 'origin']).catch(() => '')) || '').split('/')
    return at ?? (owner && isRepoSlug(owner, repo!) ? { owner, repo: repo! } : undefined)
  }
  const hub = (signal: AbortSignal) => githubCom(ghExec(undefined, GH_MS, undefined, AbortSignal.any([signal, life])))

  orca.panels.handle('history.find', async (ask, { panel, signal }) => {
    const refs = [ask.ref, ...(ask.since === undefined ? [] : [ask.since])]
    if (!isTreePath(ask.path) || !isLineNo(ask.line) || !isLineNo(ask.endLine) || ask.endLine < ask.line || !(ask.skip === undefined || isLineNo(ask.skip)) || !refs.every((r) => typeof r === 'string' && r.split('...').length < 3 && r.split('...').every(isSafeRef))) throw new Error('expected lines of a file at a plain git ref')
    const pr = github(ask.github)
    const stop = AbortSignal.any([signal, life])
    const top = await topOf(panel.id, !pr)
    const at = await repoAt(pr, top)
    const gh = hub(signal)
    const live = (rows: HistoryRow[]) => {
      const said = { id: ask.id, rows }
      if (JSON.stringify(said).length < LIVE_MAX) orca.panels.post('history.live', said, { panel: panel.id })
    }
    const withPulls = async (at: Repo, rows: HistoryRow[]) => {
      const named = await pullsOf(gh, at, rows).catch((e: Error) => (orca.log(`line history: ${e.message}`), rows))
      stop.throwIfAborted()
      return named
    }
    const blamed = async (at: Repo, sha: string) => {
      const rows = await fromGitHub(gh, at, ask, sha)
      live(rows)
      return withPulls(at, rows)
    }
    const [sha, since] = top ? await Promise.all(refs.map((r) => commitOf(top, r))) : []
    if (top && sha && (since || ask.since === undefined)) {
      const found = await fromClone(top, ask, [sha, ...(since ? [`^${since}`] : [])], stop, live)
      // Nothing before the clone's edge: GitHub knows at least the last commit of each line.
      if (found.rows.length || found.older !== 'shallow' || !at) {
        return partsOf({ ...found, rows: at && ask.since === undefined ? await withPulls(at, found.rows) : found.rows })
      }
      return partsOf<HistoryAnswer>({ rows: await blamed(at, sha), older: 'shallow' })
    }
    if (!at) throw new Error(coded('git.noPath', { path: ask.path, ref: ask.ref }))
    const [base, head] = ask.ref.split('...')
    const pinned = head ? await mergeBaseOf(gh, { ...at, number: 0 }, base!, head) : ask.ref
    return partsOf<HistoryAnswer>({ rows: await blamed(at, pinned), older: 'noClone' })
  })

  /** A commit's diff of those lines, from GitHub, where the clone does not have it. */
  orca.panels.handle('history.patch', async ({ github: g, sha, path, lines }, { panel, signal }) => {
    if (!/^[0-9a-f]{40}$/.test(sha) || !isTreePath(path) || !Array.isArray(lines)) throw new Error('expected a commit, a path and lines')
    const pr = github(g)
    const at = await repoAt(pr, await topOf(panel.id, !pr))
    if (!at) throw new Error(coded('error.noSource'))
    const { files = [] } = await hub(signal).rest<{ files?: { filename: string; patch?: string }[] }>(`repos/${at.owner}/${at.repo}/commits/${sha}`, { noWait: true })
    return partsOf({ hunks: hunksWith(files, path, lines) })
  })

  /** The review threads a PR has on that file. */
  orca.panels.handle('history.threads', async ({ github: g, number, path }, { panel, signal }) => {
    if (!isLineNo(number) || !isTreePath(path)) throw new Error('expected a pull request and a path')
    const pr = github(g)
    const at = await repoAt(pr, await topOf(panel.id, !pr))
    if (!at) throw new Error(coded('error.noSource'))
    return partsOf({ threads: (await listThreads(hub(signal), { ...at, number })).filter((x) => x.path === path) })
  })
}
