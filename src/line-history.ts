// The commits that changed the selected lines, newest first (editor/line-history.tsx). Read only: `git log -L` in the review's clone,
// which follows the lines and the file's renames, else GitHub's blame, which knows the last commit of each line only.
import type { OrcaWorkerApi } from 'orca/worker'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { type DiffLine, type Hunk, isLineNo, isRepoSlug, isTreePath } from './format'
import { execProgram, gitPath, gitTop, isSafeRef, literal, parseUnifiedDiff, run } from './git'
import { diffTexts, ghExec, githubCom, type GitHub, listThreads, mergeBaseOf, patchHunks, smallFileAt } from './github'
import { around, changeBlocks, partsOf, repoOfRemote } from './gh-model'
import { coded } from './i18n'
import type { HistoryAnswer, HistoryAsk, HistoryCommits, HistoryPull, HistoryRow, HistorySide } from './protocol'

/** Commits in one answer; the person asks for the next ones. */
const PAGE = 10
/** One search in the clone: a history of a very large repository can take longer, and is then cut. */
const GIT_MS = 20_000
const GH_MS = 20_000
const PULL_MS = 2000
/** A live row past this waits for the answer, which crosses in parts. */
const LIVE_MAX = 40_000
/** A file larger than this is not shown whole. GitHub gives no more in one answer. */
const FILE_MAX = 1_000_000
/** Commits of a file in one answer. */
const COMMITS_MAX = 2000
/** Characters of answers kept: a review and the tabs of its commits read the same ones, and Orca drops a tab's frame each time another is shown. */
const KEPT_MAX = 20_000_000
/** One that may be different the next time, as it was cut short, is kept for this long. */
const BRIEF_MS = 5 * 60_000

const SHA = /^[0-9a-f]{40}$/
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
/** What git said, and whether the time limit or the size limit ended it. `heard`: each piece as it comes. */
const said = (top: string, args: string[], signal: AbortSignal, heard?: (piece: string) => void) => new Promise<{ out: string; cut: boolean }>((done, fail) => {
  const child = execProgram('git', ['-C', top, '-c', 'diff.relative=false', '-c', 'blame.ignoreRevsFile=', '-c', 'log.showRoot=true', ...args], { timeout: GIT_MS, signal, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (signal.aborted) return fail(signal.reason as Error)
    const { killed, code } = (error ?? {}) as { killed?: boolean; code?: unknown }
    const cut = !!killed || code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
    if (error && !cut) return fail(new Error(/^fatal: .*/m.exec(stderr)?.[0] ?? error.message))
    done({ out: stdout, cut })
  })
  if (heard) child?.stdout?.on('data', heard)
})

/** `git show --cc` of a merge. Only what no parent has is its own: a line that came from one side is unchanged here, and one that a side took out is not in it. */
function mergeHunks(text: string): Hunk[] {
  const hunks: Hunk[] = []
  const ofOne = new Set<DiffLine>()
  let parents = 0
  let newNo = 0
  for (const row of text.split('\n')) {
    const head = /^(@@@+) .*?\+(\d+)(?:,\d+)? @@@+/.exec(row)
    if (head) {
      parents = head[1]!.length - 1
      newNo = Number(head[2])
      hunks.push({ header: row, lines: [] })
    } else if (hunks.length && row && row[0] !== '\\') {
      const [marks, text] = [row.slice(0, parents), row.slice(parents)]
      const line: DiffLine = marks.includes('-') ? { type: 'del', text } : { type: /^\++$/.test(marks) ? 'add' : 'ctx', newNo: newNo++, text }
      if (line.type === 'del' && marks.includes(' ')) ofOne.add(line)
      hunks.at(-1)!.lines.push(line)
    }
  }
  // Beside a line the merge wrote, it is one of those that line took the place of.
  for (const { dels, adds } of hunks.flatMap((x) => changeBlocks(x.lines))) if (adds.length) dels.forEach((l) => ofOne.delete(l))
  return hunks.map((x) => ({ ...x, lines: x.lines.filter((l) => !ofOne.has(l)) }))
}

/** The last commit of each line, the newest ten, or the newest alone. `git blame` says each as it finds it, a recent one at once, and an old line's may take
 *  as long as the whole history: `tell` gets all found so far. It names a merge only for lines written in it, as for a conflict. */
async function lastOnes(top: string, { path, line, endLine }: Pick<HistoryAsk, 'path' | 'line' | 'endLine'>, revs: string[], edge: Set<string>, signal: AbortSignal, tell?: (rows: HistoryRow[]) => void): Promise<{ rows: HistoryRow[]; cut: boolean }> {
  type Found = { sha: string; at: number; past: boolean; name: string; ranges: [number, number][]; row?: HistoryRow; stale: boolean }
  const found = new Map<string, Found>()
  const newest = () => [...found.values()].filter((x) => !x.past && !edge.has(x.sha)).sort((a, b) => b.at - a.at).slice(0, tell ? PAGE : 1)
  const rows = () => newest().flatMap(({ row }) => (row?.hunks?.length ? [row] : []))
  const read = async (x: Found) => {
    x.stale = false
    const { sha, name, ranges } = x
    // `^!`: without the parents, git reads that one commit only.
    const [row] = parseLog((await said(top, ['log', ...ranges.map(([from, to]) => `-L${from},${to}:${name}`), ...FORMAT, `${sha}^!`], signal)).out)
    if (row?.hunks?.length) return void (x.row = row)
    const { out } = await said(top, ['show', '--cc', ...FORMAT, sha, '--', literal(name)], signal)
    const own = mergeHunks(out)
    const keep = new Set<DiffLine>()
    for (const { dels, adds } of own.flatMap((h) => changeBlocks(h.lines))) {
      const these = adds.filter((l) => ranges.some(([from, to]) => l.newNo! >= from && l.newNo! <= to))
      if (these.length) [...dels, ...these].forEach((l) => keep.add(l))
    }
    const [merge] = parseLog(out)
    if (merge) x.row = { ...merge, path: name, hunks: around(own, keep, 0) }
  }
  let reading: Promise<void> | undefined
  const readNew = async () => {
    for (let next = newest().filter((x) => x.stale); next.length; next = newest().filter((x) => x.stale)) {
      await Promise.all(next.map(read))
      if (rows().length) tell?.(rows())
    }
  }
  let rest = ''
  let of: Found | undefined
  const { cut } = await said(top, ['blame', '--incremental', '--root', '--no-textconv', `-L${line},${endLine}`, ...revs, '--', path], signal, (piece) => {
    const whole = (rest + piece).split('\n')
    rest = whole.pop()!
    for (const row of whole) {
      const [, sha, from, n] = /^([0-9a-f]{40}) (\d+) \d+ (\d+)$/.exec(row) ?? []
      if (sha) {
        of = found.get(sha) ?? { sha, at: 0, past: false, name: path, ranges: [], stale: true }
        of.ranges.push([Number(from), Number(from) + Number(n) - 1])
      } else if (!of) continue
      else if (row.startsWith('committer-time ')) of.at = Number(row.slice(15))
      else if (row === 'boundary') of.past = true // `since` itself: it is before the change
      else if (row.startsWith('filename ')) {
        // The last word on these lines.
        of.name = gitPath(row.slice(9))
        of.stale = true
        found.set(of.sha, of)
      }
    }
    // One that cannot be read is left out; the rest are read at the end. The newest is known only then.
    if (tell && !reading) void (reading = readNew().finally(() => (reading = undefined))).catch(() => {})
  })
  await reading
  await readNew()
  return { rows: rows(), cut }
}

/** A shallow clone's last commits have no parents in it: git shows every line as theirs. */
const edgeOf = async (top: string) => new Set((await run(top, ['rev-parse', '--git-path', 'shallow']).then((at) => readFile(resolve(top, at.trim()), 'utf8')).catch(() => '')).split('\n').filter(Boolean))
async function fromClone(top: string, asked: HistoryAsk, revs: string[], signal: AbortSignal, live: (rows: HistoryRow[]) => void): Promise<HistoryAnswer> {
  const { path, line, endLine, skip = 0 } = asked
  const edge = await edgeOf(top)
  const ended = new AbortController()
  const lastOf = (tell: (rows: HistoryRow[]) => void) => lastOnes(top, asked, revs, edge, AbortSignal.any([signal, ended.signal]), tell).catch(() => ({ rows: [], cut: false }))
  try {
    // git keeps what `log -L` finds until its end.
    const early = skip ? undefined : lastOf(live)
    const { out, cut } = await said(top, ['log', `-L${line},${endLine}:${path}`, ...FORMAT, `--skip=${skip}`, '-n', String(PAGE + 1), ...revs], signal)
    // Ended early: its last commit may be cut short.
    const found = parseLog(out).slice(0, cut ? -1 : undefined)
    const page = found.slice(0, PAGE)
    // Git gives no diff here for a merge. One that only brought both sides together wrote none of the lines; one that blame names did.
    const merges = page.some((r) => !r.hunks?.length && !edge.has(r.sha))
    const last = merges || (cut && early) ? await (early ?? lastOf(() => {})) : undefined
    const rows = page.flatMap((r) => (edge.has(r.sha) ? [] : r.hunks?.length ? [r] : last?.rows.filter((x) => x.sha === r.sha) ?? []))
    const more = cut ? last?.rows.filter((r) => !rows.some((x) => x.sha === r.sha)) : []
    return {
      rows,
      ...(more?.length ? { last: more } : {}),
      ...(cut || (merges && last?.cut) ? { cut: true } : {}),
      // Nothing found in that time: asking again would end the same.
      ...(cut ? page.length && { next: skip + page.length } : found.length > PAGE && { next: skip + PAGE }),
      ...(found.some((r) => edge.has(r.sha)) ? { older: 'shallow' } : {})
    }
  } finally {
    ended.abort()
  }
}

const isBinary = (text: string) => text.slice(0, 8000).includes('\0') // as git tells
const sideOf = (shas: string[], path: string, text: string | 'tooLarge' | undefined): HistorySide =>
  ({ shas, path, ...(text === undefined ? { why: 'none' } : text === 'tooLarge' ? { why: 'large' } : isBinary(text) ? { why: 'binary' } : { text }) })
const textIn = async (top: string, blob: string, signal: AbortSignal) =>
  Number((await said(top, ['cat-file', '-s', blob], signal)).out) > FILE_MAX ? 'tooLarge' : (await said(top, ['cat-file', 'blob', blob], signal)).out
/** The numbers those lines have after a diff. One it takes out has none. */
const followed = (hunks: Hunk[], lines: number[]) => lines.flatMap((n) => {
  let by = 0
  for (const { type, oldNo, newNo } of hunks.flatMap((h) => h.lines)) {
    if (oldNo === n) return type === 'del' ? [] : [newNo!]
    if (oldNo && oldNo > n) break
    by += type === 'add' ? 1 : type === 'del' ? -1 : 0
  }
  return [n + by]
})
/** The newest `n` commits of a file, or as many as it takes to have `until`. A merge is one only for what someone wrote in it. */
async function commitsInClone(top: string, path: string, sha: string, n: number, until: string | undefined, signal: AbortSignal): Promise<HistoryCommits> {
  // shortcut: from the first one on each time, as `--follow` cannot skip. A few seconds in a very large repository.
  // shortcut: `--follow` has one name at a time, so it misses an edit under the old name on another branch than the rename, and takes a rename for a
  // copy where another file is more alike: the list ends there. A second log of all the names found, and `diff-tree` at a copy, would cure both.
  const read = async (n: number) => {
    // Unlike `log -L`, git says each commit as it finds it: what came before the time limit counts.
    const { out, cut } = await said(top, ['log', '--follow', '-c', '--raw', '-z', ...FORMAT, '-n', String(n + 1), sha, '--', literal(path)], signal)
    const found = `\0${out}`.split(/\0\x01(?=[0-9a-f]{40}\0)/).slice(1, cut ? -1 : undefined).map((entry) => {
      const [sha = '', author = '', date = '', subject = '', ...raw] = entry.split('\0')
      return { copy: raw.some((x) => /^\s*:.* C\d+$/.test(x)), merge: raw.some((x) => /^\s*::/.test(x)), row: { sha, author, date, subject, path: raw.filter(Boolean).at(-1) ?? path } }
    })
    // `--follow` goes on in a similar file that was there too. This one begins here.
    const born = found.findIndex((x) => x.copy)
    const all = born < 0 ? found : found.slice(0, born + 1)
    return { all: all.slice(0, n), cut: cut && born < 0, more: all.length > n }
  }
  let { all, cut, more } = await read(n)
  if (until && more && !all.some((x) => x.row.sha === until)) ({ all, cut, more } = await read(COMMITS_MAX))
  const merges = all.filter((x) => x.merge).map((x) => x.row)
  const { out } = merges.length ? await said(top, ['show', '--cc', ...FORMAT, ...merges.map((r) => r.sha), '--', ...new Set(merges.map((r) => literal(r.path)))], signal) : { out: '' }
  const own = new Set(`\n${out}`.split('\n\x01').filter((x) => mergeHunks(x).some((h) => changeBlocks(h.lines).length)).map((x) => x.slice(0, 40)))
  return { rows: all.filter((x) => !x.merge || own.has(x.row.sha)).map((x) => x.row), ...(more && all.length < COMMITS_MAX ? { more } : {}), ...(cut || more && all.length >= COMMITS_MAX ? { cut: true as const } : {}) }
}
/** The file before and after a commit, from a clone that has both. */
async function fileInClone(top: string, sha: string, path: string, signal: AbortSignal): Promise<{ before: HistorySide; after: HistorySide }> {
  const parents = (await said(top, ['log', '-1', '--no-show-signature', '--format=%P', sha], signal)).out.trim().split(' ').filter(Boolean)
  const read = (blob: string) => textIn(top, blob, signal)
  if (parents.length > 1) {
    const text = await read(`${sha}:${path}`)
    const after = sideOf([sha], path, text)
    if (!('text' in after)) return { before: { ...after, shas: parents }, after }
    const [whole] = mergeHunks((await said(top, ['show', '--cc', '-U1000000', ...FORMAT, sha, '--', literal(path)], signal)).out)
    const was = whole?.lines.filter((l) => l.type !== 'add').map((l) => l.text).join('\n')
    return { before: sideOf(parents, path, was === undefined ? text : was + (text.endsWith('\n') ? '\n' : '')), after }
  }
  // All its files, as a rename is one only beside the file that is gone: `log --follow` also takes a similar file that is still there.
  // shortcut: past 16 MB, about 110,000 files in one commit, a file may not be found. Then read the output as it comes.
  const { out } = await said(top, ['diff-tree', '-r', '--root', '-M', '-l0', '--raw', '-z', '--no-abbrev', '--no-commit-id', sha], signal)
  const [, was, now, old = path] = [...out.matchAll(/:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+) (?:R\d+\0([^\0]+)|[A-Z]\d*)\0([^\0]+)\0/g)].find((x) => x[4] === path) ?? []
  if (!was || !now) throw new Error(coded('git.noPath', { path, ref: sha }))
  const [before, after] = await Promise.all([was, now].map((blob) => (/^0+$/.test(blob) ? undefined : read(blob))))
  return { before: sideOf(parents, old, before), after: sideOf([sha], path, after) }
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

type Blame = { startingLine: number; endingLine: number; commit: { oid: string; messageHeadline: string; authoredDate: string; author: { name: string | null } | null } }
type Blamed = { ranges: Blame[]; text: string[] }
/** Without the PRs: asked for with every range of a long file, GitHub gives up after 10 s (HTTP 502). */
async function blameOf(gh: GitHub, at: Repo, path: string, sha: string): Promise<Blamed> {
  const { repository: { object } } = await gh.graphql<{ repository: { object: { blame: { ranges: Blame[] }; file: { object: { text?: string | null } | null } | null } | null } }>(
    `query($owner: String!, $repo: String!, $sha: GitObjectID!, $path: String!) { repository(owner: $owner, name: $repo) { object(oid: $sha) { ... on Commit { file(path: $path) { object { ... on Blob { text } } } blame(path: $path) { ranges { startingLine endingLine commit { oid messageHeadline authoredDate author { name } } } } } } } }`, { ...at, sha, path }, { noWait: true })
  if (!object) throw new Error(coded('git.noPath', { path, ref: sha }))
  return { ranges: object.blame.ranges, text: object.file?.object?.text?.split('\n') ?? [] }
}
function fromGitHub({ ranges, text }: Blamed, { path, line, endLine }: Pick<HistoryAsk, 'path' | 'line' | 'endLine'>): HistoryRow[] {
  const rows = new Map<string, HistoryRow & { lines: string[] }>()
  for (const { startingLine, endingLine, commit: c } of ranges) {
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
    const keep = new Set(shown)
    for (const { dels, adds } of file.hunks.flatMap((h) => changeBlocks(h.lines))) if (dels.length === adds.length) adds.forEach((l, k) => shown.has(l) && keep.add(dels[k]!))
    const hunks = around(file.hunks, keep, AROUND)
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
    const [owner, repo] = at ? [] : (top && repoOfRemote((await run(top, ['remote', 'get-url', 'origin']).catch(() => '')).trim()) || '').split('/')
    return at ?? (owner && isRepoSlug(owner, repo!) ? { owner, repo: repo! } : undefined)
  }
  const hub = (signal: AbortSignal, top?: string) => githubCom(ghExec([top], GH_MS, undefined, AbortSignal.any([signal, life])))

  /** When. */
  const failed = new WeakMap<Promise<unknown>, number>()
  /** Asks GitHub once, so no one request's end ends it. A failure stays for a minute: each line the person goes to would ask again. */
  const once = <T>(of: Map<string, Promise<T>>, key: string, get: () => Promise<T>): Promise<T> => {
    const had = of.get(key)
    if (had && !(Date.now() - (failed.get(had) ?? Infinity) > 60_000)) return had
    const read = get()
    of.set(key, read)
    read.catch(() => failed.set(read, Date.now()))
    return read
  }
  /** Files blamed on GitHub, whatever lines are asked about. The newest twenty. `again`: also one that failed just now. */
  const blames = new Map<string, Promise<Blamed>>()
  const blamedFile = (at: Repo, path: string, ref: string, top: string | undefined, again = false): Promise<Blamed> => {
    const key = JSON.stringify([at.owner, at.repo, path, ref])
    if (again && failed.has(blames.get(key)!)) blames.delete(key)
    const read = once(blames, key, async () => {
      const gh = hub(life, top)
      const [base, head] = ref.split('...')
      return blameOf(gh, at, path, head ? await mergeBaseOf(gh, { ...at, number: 0 }, base!, head) : ref)
    })
    if (blames.size > 20) blames.delete(blames.keys().next().value!)
    return read
  }
  type Kept = { read: Promise<unknown>; stop: AbortController; asking: number; size: number; until: number }
  const kept = new Map<string, Kept>()
  /** Reads once for all who ask, and keeps the answer. It ends early when all of them left. `brief`: not for long. */
  function remember<T>(key: unknown[], signal: AbortSignal, get: (stop: AbortSignal) => Promise<T>, brief: (x: T) => unknown = () => false): Promise<T> {
    signal.throwIfAborted()
    const name = JSON.stringify(key)
    const forget = (x: Kept) => { if (kept.get(name) === x) kept.delete(name) }
    let x = kept.get(name)
    if (!x || x.until < Date.now()) {
      const stop = new AbortController()
      const mine: Kept = x = { stop, asking: 0, size: 0, until: Infinity, read: get(AbortSignal.any([stop.signal, life])) }
      mine.read.then((answer) => {
        mine.size = JSON.stringify(answer).length
        if (brief(answer as T)) mine.until = Date.now() + BRIEF_MS
        let sum = [...kept.values()].reduce((n, k) => n + k.size, 0)
        for (const [name, k] of kept) if (sum > KEPT_MAX && k !== mine) sum -= k.size, kept.delete(name)
      }, () => forget(mine))
    }
    const mine = x
    kept.delete(name)
    kept.set(name, mine) // the newest last
    mine.asking++
    return new Promise<T>((done, fail) => {
      const left = () => {
        fail(signal.reason as Error)
        if (!--mine.asking && !mine.size) forget(mine), mine.stop.abort()
      }
      signal.addEventListener('abort', left, { once: true })
      mine.read.then((answer) => done(answer as T), fail).finally(() => {
        signal.removeEventListener('abort', left)
        if (!signal.aborted) mine.asking--
      })
    })
  }
  const checkAsk = (ask: Pick<HistoryAsk, 'path' | 'line' | 'endLine'>, refs: unknown[]) => {
    if (!isTreePath(ask.path) || !isLineNo(ask.line) || !isLineNo(ask.endLine) || ask.endLine < ask.line || !refs.every((r) => typeof r === 'string' && r.split('...').length < 3 && r.split('...').every(isSafeRef))) throw new Error('expected lines of a file at a plain git ref')
  }

  orca.panels.handle('history.find', async (ask, { panel, signal }) => {
    const refs = [ask.ref, ...(ask.since === undefined ? [] : [ask.since])]
    checkAsk(ask, refs)
    if (!(ask.skip === undefined || isLineNo(ask.skip))) throw new Error('expected a number of commits')
    const pr = github(ask.github)
    const stop = AbortSignal.any([signal, life])
    const top = await topOf(panel.id, !pr)
    const at = await repoAt(pr, top)
    const [sha, since] = top ? await Promise.all(refs.map((r) => commitOf(top, r))) : []
    const live = (rows: HistoryRow[]) => {
      const said = { id: ask.id, rows }
      if (JSON.stringify(said).length < LIVE_MAX) orca.panels.post('history.live', said, { panel: panel.id })
    }
    let unnamed = false
    return partsOf(await remember<HistoryAnswer>(['find', top, at, sha ?? ask.ref, since ?? ask.since, ask.path, ask.line, ask.endLine, ask.skip], stop, async (stop) => {
      const withPulls = async (at: Repo, rows: HistoryRow[]) => {
        const named = await pullsOf(hub(stop, top), at, rows).catch((e: Error) => (orca.log(`line history: ${e.message}`), unnamed = true, rows))
        stop.throwIfAborted()
        return named
      }
      const blamed = async (at: Repo, ref: string) => {
        const rows = fromGitHub(await blamedFile(at, ask.path, ref, top, true), ask)
        stop.throwIfAborted()
        live(rows)
        return withPulls(at, rows)
      }
      if (top && sha && (since || ask.since === undefined)) {
        const found = await fromClone(top, ask, [sha, ...(since ? [`^${since}`] : [])], stop, live)
        // Nothing before the clone's edge: GitHub knows at least the last commit of each line.
        if (found.rows.length || found.last || found.older !== 'shallow' || !at) {
          if (!at || ask.since !== undefined) return found
          const named = await withPulls(at, [...found.rows, ...(found.last ?? [])])
          const n = found.rows.length
          return { ...found, rows: named.slice(0, n), ...(found.last ? { last: named.slice(n) } : {}) }
        }
        return { rows: await blamed(at, sha), older: 'shallow' }
      }
      if (!at) throw new Error(coded('git.noPath', { path: ask.path, ref: ask.ref }))
      return { rows: await blamed(at, ask.ref), older: 'noClone' }
    }, (x) => unnamed || x.cut || x.older))
  })

  /** Of a commit: many lines have the same one. */
  const pulls = new Map<string, Promise<HistoryPull | undefined>>()
  /** What shows a commit waits for its PR's number, not for a network that is away: null. */
  const pullSoon = (at: Repo, row: HistoryRow, top?: string) =>
    Promise.race([once(pulls, `${at.owner}/${at.repo} ${row.sha}`, async () => (await pullsOf(hub(life, top), at, [row]))[0]!.pull), new Promise<null>((go) => setTimeout(go, PULL_MS, null))]).catch(() => null)
  orca.panels.handle('history.line', async (ask, { panel, signal }) => {
    checkAsk(ask, [ask.ref])
    const pr = github(ask.github)
    const stop = AbortSignal.any([signal, life])
    const top = await topOf(panel.id, !pr)
    const at = await repoAt(pr, top)
    const [sha, edge] = top ? await Promise.all([commitOf(top, ask.ref), edgeOf(top)]) : []
    let row = top && sha ? (await lastOnes(top, ask, [sha], edge!, stop)).rows[0] : undefined
    if (!row && at && (!sha || edge!.size)) row = fromGitHub(await blamedFile(at, ask.path, sha ?? ask.ref, top), ask)[0]
    stop.throwIfAborted()
    if (!row || !at) return partsOf(row ? { row } : {})
    const mine = row
    const pull = await pullSoon(at, mine, top)
    return partsOf({ row: { ...row, ...(pull ? { pull } : {}) }, ...(pull === null ? { late: true as const } : {}) })
  })

  /** What GitHub says of a commit. The newest twenty. */
  type Commit = { parents?: { sha: string }[]; files?: { filename: string; previous_filename?: string; status: string; patch?: string }[] }
  const commits = new Map<string, Promise<Commit>>()
  const commitAt = ({ owner, repo }: Repo, sha: string, top?: string) => {
    const key = `repos/${owner}/${repo}/commits/${sha}`
    if (failed.has(commits.get(key)!)) commits.delete(key)
    const read = once(commits, key, () => hub(life, top).rest<Commit>(key, { noWait: true }))
    if (commits.size > 20) commits.delete(commits.keys().next().value!)
    return read
  }

  /** A commit's diff of those lines, from GitHub, where the clone does not have it. */
  orca.panels.handle('history.patch', async ({ github: g, sha, path, lines }, { panel }) => {
    if (!SHA.test(sha) || !isTreePath(path) || !Array.isArray(lines)) throw new Error('expected a commit, a path and lines')
    const pr = github(g)
    const top = await topOf(panel.id, !pr)
    const at = await repoAt(pr, top)
    if (!at) throw new Error(coded('error.noSource'))
    const { files = [] } = await commitAt(at, sha, top)
    return partsOf(hunksWith(files, path, lines))
  })

  /** GitHub's list of a path begins with the commit that gave the file this name: before that it goes on under the old one. */
  async function commitsOnGitHub(gh: GitHub, at: Repo, path: string, ref: string, n: number, until?: string, top?: string): Promise<HistoryCommits> {
    type Entry = { sha: string; commit: { message: string; author: { name?: string; date?: string } | null } }
    const rows: HistoryRow[] = []
    const enough = () => rows.length >= COMMITS_MAX || (rows.length >= n && (!until || rows.some((r) => r.sha === until)))
    for (let page = 1; ; page++) {
      const got = await gh.rest<Entry[]>(`repos/${at.owner}/${at.repo}/commits?${new URLSearchParams({ sha: ref, path, per_page: '100', page: String(page) })}`, { noWait: true })
      rows.push(...got.map(({ sha, commit: { message, author } }) => ({ sha, author: author?.name ?? '', date: author?.date ?? '', subject: message.split('\n')[0]!, path })))
      const last = rows.at(-1)
      if (got.length < 100) {
        if (last?.path !== path) return { rows }
        const { parents = [], files = [] } = await commitAt(at, last.sha, top)
        const was = files.find((f) => f.filename === path && f.status === 'renamed')?.previous_filename
        if (!was || !parents[0]) return { rows };
        [path, ref, page] = [was, parents[0].sha, 0]
      }
      if (enough()) return { rows, ...(rows.length < COMMITS_MAX ? { more: true } : { cut: true }) }
    }
  }
  orca.panels.handle('history.commits', async ({ github: g, path, ref, n, until }, { panel, signal }) => {
    checkAsk({ path, line: 1, endLine: 1 }, [ref])
    if (!isLineNo(n) || !(until === undefined || SHA.test(until))) throw new Error('expected a number of commits')
    const pr = github(g)
    const stop = AbortSignal.any([signal, life])
    const top = await topOf(panel.id, !pr)
    const at = await repoAt(pr, top)
    const [sha, edge] = top ? await Promise.all([commitOf(top, ref), edgeOf(top)]) : []
    const max = Math.min(n, COMMITS_MAX)
    return partsOf(await remember<HistoryCommits>(['commits', top, at, sha ?? ref, path, max, until], stop, async (stop) => {
      if (top && sha && !edge!.size) return commitsInClone(top, path, sha, max, until, stop)
      if (at) {
        const gh = hub(stop, top)
        const [base, head] = ref.split('...')
        const read = async () => commitsOnGitHub(gh, at, path, sha ?? (head ? await mergeBaseOf(gh, { ...at, number: 0 }, base!, head) : ref), max, until, top)
        const found = await read().catch((e: Error) => { if (!sha) throw e; orca.log(`file history: ${e.message}`) })
        stop.throwIfAborted()
        if (found?.rows.length) return found
      }
      if (!top || !sha) throw new Error(coded('git.noPath', { path, ref }))
      const { rows, ...rest } = await commitsInClone(top, path, sha, max, until, stop)
      return { rows: rows.filter((r) => !edge!.has(r.sha)), ...rest, older: 'shallow' }
    }, (x) => x.cut || x.older))
  })

  orca.panels.handle('history.file', async ({ github: g, sha, path, from, pull }, { panel, signal }) => {
    if (!SHA.test(sha) || !isTreePath(path)) throw new Error('expected a commit and a path')
    if (from && !(SHA.test(from.sha) && isTreePath(from.path) && Array.isArray(from.lines) && from.lines.every(isLineNo))) throw new Error('expected lines of a commit')
    const pr = github(g)
    const stop = AbortSignal.any([signal, life])
    const top = await topOf(panel.id, !pr)
    const at = await repoAt(pr, top)
    const [file, lines, by] = await Promise.all([
      fileOf(top, at, sha, path, stop),
      from && textAt(top, at, from.sha, from.path, stop).catch(() => undefined),
      pull && at ? pullSoon(at, { sha, path, author: '', date: '', subject: '' }, top) : undefined
    ])
    // Not known is said by none, never by a guess.
    const on = async (side: HistorySide) => ('text' in side && lines !== undefined ? followed(await diffTexts(lines, side.text, top), from!.lines) : [])
    const [old, now] = from ? await Promise.all([file.before, file.after].map((side) => on(side).catch(() => []))) : []
    stop.throwIfAborted()
    return partsOf({ ...file, ...(old && now ? { lines: { old, new: now } } : {}), ...(by ? { pull: by } : {}) })
  })
  const fileOf = (top: string | undefined, at: Repo | undefined, sha: string, path: string, signal: AbortSignal) =>
    remember(['file', top, at, sha, path], signal, (stop) => wholeFile(top, at, sha, path, stop))
  const inClone = async (top: string | undefined, sha: string): Promise<boolean> => !!top && !!(await commitOf(top, sha))
  async function textAt(top: string | undefined, at: Repo | undefined, sha: string, path: string, stop: AbortSignal): Promise<string | undefined> {
    const text = await inClone(top, sha) ? await textIn(top!, `${sha}:${path}`, stop) : at && await smallFileAt(hub(stop, top), at, path, sha, FILE_MAX)
    return text === 'tooLarge' || (text && isBinary(text)) ? undefined : text
  }
  async function wholeFile(top: string | undefined, at: Repo | undefined, sha: string, path: string, stop: AbortSignal): Promise<{ before: HistorySide; after: HistorySide }> {
    if (await inClone(top, sha) && !(await edgeOf(top!)).has(sha)) return fileInClone(top!, sha, path, stop)
    if (!at) throw new Error(coded('error.noSource'))
    const { parents = [], files = [] } = await commitAt(at, sha, top)
    // shortcut: GitHub names the first 300 files of a commit. The others are on its next pages.
    const file = files.find((f) => f.filename === path)
    if (!file) throw new Error(coded('git.noPath', { path, ref: sha }))
    const gh = hub(stop, top)
    const old = (file.status === 'renamed' && file.previous_filename) || path
    const read = async (name: string, ref: string) => {
      const text = await smallFileAt(gh, at, name, ref, FILE_MAX)
      if (text === undefined) throw new Error(coded('git.noPath', { path: name, ref }))
      return text
    }
    const [before, after] = await Promise.all([['added', 'copied'].includes(file.status) || !parents[0] ? undefined : read(old, parents[0].sha), file.status === 'removed' ? undefined : read(path, sha)])
    return { before: sideOf(parents.slice(0, 1).map((p) => p.sha), old, before), after: sideOf([sha], path, after) }
  }

  /** The review threads a PR has on that file. */
  orca.panels.handle('history.threads', async ({ github: g, number, path }, { panel, signal }) => {
    if (!isLineNo(number) || !isTreePath(path)) throw new Error('expected a pull request and a path')
    const pr = github(g)
    const top = await topOf(panel.id, !pr)
    const at = await repoAt(pr, top)
    if (!at) throw new Error(coded('error.noSource'))
    const all = await remember(['threads', at, number], AbortSignal.any([signal, life]), (stop) => listThreads(hub(stop, top), { ...at, number }, undefined, { noWait: true }), () => true)
    return partsOf({ threads: all.filter((x) => x.path === path) })
  })

  return {
    /** Begins to read a commit's file before its tab asks for it. */
    ahead: ({ path: cwd }: { path: string }, { github: g, sha, path }: { github?: Repo; sha: string; path: string }) => void (async () => {
      const top = await gitTop(cwd).catch(() => undefined)
      await fileOf(top, await repoAt(github(g), top), sha, path, life)
    })().catch(() => {}) // said when the tab asks
  }
}
