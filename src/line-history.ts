// The commits that changed the selected lines, newest first (editor/line-history.tsx). Read only: `git log -L` in the review's clone,
// which follows the lines and the file's renames, else GitHub's blame, which knows the last commit of each line only.
import type { OrcaWorkerApi } from 'orca/worker'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { type Hunk, isLineNo, isRepoSlug, isTreePath } from './format'
import { execProgram, gitTop, isSafeRef, parseUnifiedDiff, run } from './git'
import { ghExec, githubCom, type GitHub, listThreads, mergeBaseOf, patchHunks } from './github'
import { changeBlocks, partsOf, repoOfRemote } from './gh-model'
import { coded } from './i18n'
import type { HistoryAnswer, HistoryAsk, HistoryPull, HistoryRow } from './protocol'

/** Commits in one answer; the person asks for the next ones. */
const PAGE = 10
/** One search in the clone: a history of a very large repository can take longer, and is then cut. */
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

const FORMAT = ['--format=%x01%H%x00%an%x00%aI%x00%s', '-M', '--no-color', '--no-ext-diff', '--no-textconv', '--no-show-signature', '--src-prefix=a/', '--dst-prefix=b/']
/** What git said, and whether the time limit or the size limit ended it. */
const said = (top: string, args: string[], signal: AbortSignal) => new Promise<{ out: string; cut: boolean }>((done, fail) => {
  execProgram('git', ['-C', top, '-c', 'diff.relative=false', '-c', 'blame.ignoreRevsFile=', ...args], { timeout: GIT_MS, signal, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (signal.aborted) return fail(signal.reason as Error)
    const { killed, code } = (error ?? {}) as { killed?: boolean; code?: unknown }
    const cut = !!killed || code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
    if (error && !cut) return fail(new Error(/^fatal: .*/m.exec(stderr)?.[0] ?? error.message))
    done({ out: stdout, cut })
  })
})

/** The last commit of each line, the newest ten: at once also where the whole history takes long. */
async function lastOnes(top: string, { path, line, endLine }: HistoryAsk, revs: string[], signal: AbortSignal): Promise<HistoryRow[]> {
  const { out } = await said(top, ['blame', '--porcelain', '--root', '--no-textconv', `-L${line},${endLine}`, ...revs, '--', path], signal)
  const found = new Map<string, { at: number; past: boolean; name: string; lines: string[] }>()
  let of = { at: 0, past: false, name: path, lines: [] as string[] }
  let from: [number, number] | undefined
  for (const row of out.split('\n')) {
    const [, sha, no, n] = /^([0-9a-f]{40}) (\d+) \d+(?: (\d+))?$/.exec(row) ?? []
    if (sha) {
      of = found.get(sha) ?? { at: 0, past: false, name: path, lines: [] }
      found.set(sha, of)
      if (n) from = [Number(no), Number(no) + Number(n) - 1]
    } else if (row.startsWith('committer-time ')) of.at = Number(row.slice(15))
    else if (row === 'boundary') of.past = true // `since` itself: it is before the change
    else if (row.startsWith('filename ')) of.name = row.slice(9)
    else if (row.startsWith('\t') && from) of.lines.push(`-L${from[0]},${from[1]}:${of.name}`), from = undefined
  }
  const newest = [...found].filter(([, x]) => !x.past).sort(([, a], [, b]) => b.at - a.at).slice(0, PAGE)
  // `^!`: without the parents, git reads that one commit only.
  return (await Promise.all(newest.map(([sha, { lines }]) => said(top, ['log', ...lines, ...FORMAT, `${sha}^!`], signal)))).flatMap(({ out }) => parseLog(out))
}

async function fromClone(top: string, asked: HistoryAsk, revs: string[], signal: AbortSignal, live: (rows: HistoryRow[]) => void): Promise<HistoryAnswer> {
  const { path, line, endLine, skip = 0 } = asked
  // A shallow clone's last commits have no parents in it: git shows every line as theirs.
  const edge = new Set((await run(top, ['rev-parse', '--git-path', 'shallow']).then((at) => readFile(resolve(top, at.trim()), 'utf8')).catch(() => '')).split('\n').filter(Boolean))
  // A merge of changes on both sides comes without a diff: it changed none of the lines itself.
  const known = (rows: HistoryRow[]) => rows.filter((r) => r.hunks?.length && !edge.has(r.sha))
  const ended = new AbortController()
  try {
    // git keeps what `log -L` finds until its end.
    const last = skip ? [] : lastOnes(top, asked, revs, AbortSignal.any([signal, ended.signal])).then((rows) => (live(known(rows)), known(rows))).catch(() => [])
    const { out, cut } = await said(top, ['log', `-L${line},${endLine}:${path}`, ...FORMAT, `--skip=${skip}`, '-n', String(PAGE + 1), ...revs], signal)
    // Ended early: its last commit may be cut short.
    const found = parseLog(out).slice(0, cut ? -1 : undefined)
    const page = found.slice(0, PAGE)
    const rows = known(page)
    const older = found.some((r) => edge.has(r.sha)) ? { older: 'shallow' as const } : {}
    if (!cut) return { rows, ...(found.length > PAGE ? { next: skip + PAGE } : {}), ...older }
    const more = (await last).filter((r) => !rows.some((x) => x.sha === r.sha))
    // Nothing found in that time: asking again would end the same.
    return { rows: [...rows, ...more], cut, ...(page.length ? { next: skip + page.length } : {}), ...older }
  } finally {
    ended.abort()
  }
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

/** Rows shown around a line. */
const AROUND = 3
/** What a commit did to those lines, in `path` or, renamed since, in the file that has most of them. `on`: the numbers they have there,
 *  only where it is sure: a text it wrote elsewhere too counts next to a sure one. */
export function hunksWith(files: { filename: string; patch?: string }[], path: string, lines: string[]): { hunks: Hunk[]; path: string; on: number[] } {
  // A brace is on every line: it counts when there is nothing else.
  for (const telling of [/[\p{L}\p{N}]/u, /\S/]) {
    const wanted = new Set(lines.filter((l) => telling.test(l)))
    const [file, rival] = files.map(({ filename, patch }) => {
      const hunks = patchHunks(patch ?? '')
      const adds = hunks.flatMap((h) => h.lines).filter((l) => l.type === 'add')
      return { filename, hunks, adds, n: new Set(adds.map((l) => l.text).filter((x) => wanted.has(x))).size }
    }).filter((f) => f.n).sort((a, b) => b.n - a.n || Number(b.filename === path) - Number(a.filename === path))
    if (!file) continue
    // It wrote all of them in one file: one that lacks some, or two alike, may be another one.
    const isIt = file.n === wanted.size && (file.filename === path || rival?.n !== file.n)
    const { adds } = file
    const at = new Map<number, number>()
    for (const text of isIt && !telling.test('}') ? wanted : []) {
      const places = (all: string[]) => all.flatMap((x, i) => (x === text ? [i] : []))
      const [here, there] = [places(lines), places(adds.map((l) => l.text))]
      if (here.length === there.length) here.forEach((i, k) => at.set(i, there[k]!))
    }
    for (const step of [1, -1]) for (let i = step > 0 ? 1 : lines.length - 2; lines[i] !== undefined; i += step) {
      const beside = at.get(i - step)
      const next = beside === undefined ? undefined : adds[beside + step]
      if (!at.has(i) && next?.text === lines[i] && next!.newNo === adds[beside!]!.newNo! + step) at.set(i, beside! + step)
    }
    const sure = new Set([...at.values()].map((k) => adds[k]!))
    const shown = sure.size ? sure : new Set(adds.filter((l) => wanted.has(l.text)))
    const hunks = file.hunks.flatMap((h) => {
      const keep = new Set(shown)
      for (const { dels, adds } of changeBlocks(h.lines)) if (dels.length === adds.length) adds.forEach((l, k) => shown.has(l) && keep.add(dels[k]!))
      const near = h.lines.map((_, i) => h.lines.slice(Math.max(0, i - AROUND), i + AROUND + 1).some((l) => keep.has(l)))
      const parts: Hunk[] = []
      h.lines.forEach((l, i) => {
        if (!near[i]) return
        if (!near[i - 1]) parts.push({ header: h.header, lines: [] })
        parts.at(-1)!.lines.push(l)
      })
      return parts
    })
    return { hunks, path: file.filename, on: [...sure].map((l) => l.newNo!).sort((a, b) => a - b) }
  }
  return { hunks: [], path, on: [] }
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
    return partsOf(hunksWith(files, path, lines))
  })

  /** The review threads a PR has on that file. */
  orca.panels.handle('history.threads', async ({ github: g, number, path }, { panel, signal }) => {
    if (!isLineNo(number) || !isTreePath(path)) throw new Error('expected a pull request and a path')
    const pr = github(g)
    const at = await repoAt(pr, await topOf(panel.id, !pr))
    if (!at) throw new Error(coded('error.noSource'))
    return partsOf({ threads: (await listThreads(hub(signal), { ...at, number }, undefined, { noWait: true })).filter((x) => x.path === path) })
  })
}
