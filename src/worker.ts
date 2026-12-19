// The plugin's worker: answers the review editor (open a file, status bar, git diff, hand-off), runs the
// palette commands and waits on agent jobs. The director, explainer and agent sessions' requests are in
// agent-session.ts; everything else is in the request, Orca or the review file.
import type { OrcaWorkerApi } from 'orca/worker'
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { gitChangedSince, gitDiff, gitHead, gitShow, gitSnapshot, workspacePath as pathInWorkspace } from './git'
import { ghChecks } from './checks'
import { AGAIN_PROMPT, agentWaiter, CONVERT_PROMPT, deliver, type DeliverOptions, findReviewFile, handOff, inWorkspace, isInside, newestReviewFile, tailOf, unpack, uploadPart, WORKER_GEN, writeSubmitted, type HandoffResult } from './handoff'
import { ASKS } from './skills'
import { isRepoPath, parseReview, type Review, type ReviewFile, textTag } from './format'
import './protocol'
import { codeOf, coded, locale, setLocale, t, text as textOf } from './i18n'
import { excludeReviews, realReviewsDir, recordDecisions } from './ledger-io'
import { writeAtomic } from './ask-reply'
import { importId } from './import'
import { callTool } from '../mcp/tools'
import { ghPrChecks } from './github'
import { autoOpened, branchPrOf, githubRequests, openCreatedPr, openPullRequest, resolvePrInput } from './gh-worker'
import { partOf, partsOf } from './gh-model'
import { closeRequests, directorRequests, sessionRequests } from './agent-session'
import { marksOf, newsSince, resend, roundDone, type Marks } from './decisions'

const STATUS_ITEM = 'review'
/** A review editor's status report counts this long; its editor re-sends every 30 s while visible. */
export const STATUS_TTL_MS = 75_000
/** A report this recent means its editor is on screen: a visible editor reports every 30 s. */
const LOOK_MS = 40_000
const REVIEWS = join('.orca', 'reviews')
type Workspace = { id: string; name: string; path: string; kind?: 'worktree' | 'folder' }
const trimSlash = (p: string) => p.replace(/[\\/]+$/, '')
const isLocal = (w: { hostId: string | null }) => w.hostId === 'local' || w.hostId === null
/** This machine's row first: a remote workspace can share a path with a local one. */
const pick = <W extends { hostId: string | null }>(rows: W[]) => rows.find(isLocal) ?? rows[0]

/** The workspace a review names by path, or else the focused one. Only workspaces Orca lists on this
 *  machine: the editor never gets to pick an arbitrary folder for git or editor.open. A remote (SSH,
 *  runtime) one is refused by name: git and the review files are read with this machine's node:fs and git,
 *  and the host API has no file or process call that reaches another host. */
async function resolveWorkspace(orca: OrcaWorkerApi, workspacePath?: string): Promise<Workspace> {
  const { workspaces } = await orca.host.call('workspace.list')
  const here = <W extends { name: string; hostId: string | null }>(w: W) => {
    if (!isLocal(w)) throw new Error(coded('workspace.remote', { name: w.name, host: w.hostId ?? '' }))
    return w
  }
  if (workspacePath) {
    const hit = pick(workspaces.filter((w) => trimSlash(w.path) === trimSlash(workspacePath)))
    if (!hit) throw new Error(`no local Orca workspace at ${workspacePath}`)
    return here(hit)
  }
  const ctx = await orca.host.call('workspace.readContext')
  if (!ctx) throw new Error('no workspace is focused')
  // readContext's id is not always workspace.list's id; fall back to name + branch.
  const hit =
    pick(workspaces.filter((w) => w.id === ctx.workspaceId)) ??
    pick(workspaces.filter((w) => w.name === ctx.displayName && (w.branch ?? '') === ctx.branch))
  if (!hit) throw new Error(`cannot find the focused workspace "${ctx.displayName}"`)
  return here(hit)
}

/** A huge working-tree change (a lockfile, a generated bundle) keeps its files, but a hunk past this budget is sent cut
 *  (its header, no lines): 마지막으로 본 이후 lists it as too large to show instead of drawing every line. (partsOf already
 *  carries an answer over Orca's 1 MiB limit: this bounds what is read into the tab and drawn.) */
export const DELTA_BUDGET = 700_000
export function capFiles(files: ReviewFile[], budget = DELTA_BUDGET): ReviewFile[] {
  let left = budget
  const bytes = new TextEncoder()
  return files.map((f) => {
    const hunks = (f.hunks ?? []).map((hk) => {
      const n = bytes.encode(JSON.stringify(hk)).length
      const cut = { header: hk.header, lines: [] }
      // A cut hunk costs its header too; past that even the header is dropped.
      return n <= left ? ((left -= n), hk) : (left -= bytes.encode(JSON.stringify(cut)).length) >= 0 ? cut : undefined
    })
    return { ...f, hunks: hunks.filter((hk) => hk !== undefined) }
  })
}

async function openInEditor(orca: OrcaWorkerApi, ws: Workspace, rel: string) {
  if (rel.startsWith(REVIEWS)) await excludeReviews(ws.path, (m) => orca.log(m))
  // editor.open alone does not show another workspace (a bot chat may have the focus): show it first.
  await orca.host.call('workspace.open', { workspaceId: ws.id })
  // shortcut: editor.open has no line/column, so the file opens at its top; add one when Orca does.
  await orca.host.call('editor.open', { workspaceId: ws.id, path: rel })
}

/** Ends the worker's background waits (a self-review hand-over, the status expiry) on deactivate. */
let life = new AbortController()

export function deactivate(): void {
  closeRequests()
  life.abort()
  life = new AbortController()
}

/** The newest `_workspace/code-review/<target>/10_report.json` (a self-review harness's report), skipping `<target>_prev`. */
export async function latestSelfReport(root: string): Promise<{ file: string; t: number } | undefined> {
  const dir = join(root, '_workspace', 'code-review')
  const found = await Promise.all(
    (await readdir(dir).catch(() => [] as string[])).filter((n) => !n.endsWith('_prev')).map(async (n) => {
      const file = join(dir, n, '10_report.json')
      const t = (await stat(file).catch(() => undefined))?.mtimeMs
      return t === undefined ? undefined : { file, t }
    })
  )
  return found.filter((x): x is { file: string; t: number } => !!x).sort((a, b) => b.t - a.t)[0]
}
/** The newest `_workspace/code-review/<target>/` with only Markdown (`NN_*.md`, no 10_report.json): another
 *  self-review harness, whose final report is a chat message. Its time is its newest such file. */
export async function latestSelfMarkdown(root: string): Promise<{ dir: string; target: string; files: string[]; t: number } | undefined> {
  const dir = join(root, '_workspace', 'code-review')
  const found = await Promise.all(
    (await readdir(dir).catch(() => [] as string[])).filter((n) => !n.endsWith('_prev')).map(async (target) => {
      const names = await readdir(join(dir, target)).catch(() => [] as string[])
      const files = names.filter((n) => /^\d\d_.*\.md$/.test(n)).sort()
      if (!files.length || names.includes('10_report.json')) return undefined
      const t = Math.max(...(await Promise.all(files.map((n) => stat(join(dir, target, n)).then((x) => x.mtimeMs, () => 0)))))
      return { dir: join(dir, target), target, files, t }
    })
  )
  return found.filter((x) => !!x).sort((a, b) => b!.t - a!.t)[0]
}
/** Opens the review imported from a report, importing it first unless that report and head already were. */
async function openReport(orca: OrcaWorkerApi, ws: Workspace, file: string): Promise<string | undefined> {
  const id = importId(JSON.parse(await readFile(file, 'utf8')))
  if (!id) return undefined
  const rel = join(REVIEWS, `${id}.orcareview`)
  const have = await stat(join(ws.path, rel)).then(() => true, () => false)
  if (!have) await callTool('review_import', { workspace: ws.path, path: file, id }, { cwd: ws.path })
  await openInEditor(orca, ws, rel)
  return `${have ? 'Opened' : 'Imported and opened'} ${rel}`
}

/** Orca starts the manifest's MCP server without a plugin path, so its launcher reads this file to find mcp/server.mjs. */
export const MCP_POINTER = join(homedir(), '.verdict', 'mcp-server')
async function recordMcpServer(): Promise<void> {
  await mkdir(join(homedir(), '.verdict'), { recursive: true })
  await writeFile(MCP_POINTER, fileURLToPath(new URL('../mcp/server.mjs', import.meta.url)))
}

export default function activate(orca: OrcaWorkerApi): void {
  recordMcpServer().catch((e: Error) => console.warn(`verdict: could not write ${MCP_POINTER}: ${e.message}`))
  // Until an editor reports Orca's language: the system's (unless already set, as tests do).
  if (locale() === 'en') setLocale(Intl.DateTimeFormat().resolvedOptions().locale)
  const ghDeps = { resolveWorkspace: (p?: string) => resolveWorkspace(orca, p), openInEditor: (ws: Workspace, rel: string) => openInEditor(orca, ws, rel) }
  // Editors left open across a restart still wait for events of jobs this worker never had.
  orca.panels.post('worker.started', { gen: WORKER_GEN })
  directorRequests(orca, ghDeps)
  githubRequests(orca, ghDeps)
  sessionRequests(orca, { ...ghDeps, tabFile: (panel: string, tags: string[] | undefined) => tabFile(panel, tags) })

  orca.panels.handle('review.openFile', async ({ workspacePath, path }) => {
    if (!isRepoPath(path)) throw new Error('path must be relative to the workspace')
    const ws = await resolveWorkspace(orca, workspacePath)
    const inside = await pathInWorkspace(ws.path, path)
    if (!inside) throw new Error(coded('error.outsideWorkspace', { path, workspace: ws.name }))
    await openInEditor(orca, ws, inside)
    return { opened: true as const }
  })

  // Each review editor's last report, by panel. Orca sends no "editor closed" and keeps restored tabs of
  // hidden workspaces mounted, so a report counts only while its editor keeps sending (a heartbeat every
  // 30 s while visible) and only for the focused workspace: another workspace's review never shows or wins.
  type Report = { panel: string; at: number; review: { title: string; findingIds: string[]; workspacePath?: string; id?: string; tags?: string[] } }
  const reports = new Map<string, Report>()
  const fresh = () => [...reports.values()].filter((r) => Date.now() - r.at < STATUS_TTL_MS).sort((a, b) => b.at - a.at)
  let expiry: ReturnType<typeof setTimeout> | undefined
  life.signal.addEventListener('abort', () => clearTimeout(expiry), { once: true })
  const inside = (path: string | undefined, ws: Workspace) => !!path && trimSlash(path) === trimSlash(ws.path)
  const plain = () => orca.host.call('statusBar.update', { id: STATUS_ITEM, text: 'Review', icon: 'check', tone: 'neutral', tooltip: 'Verdict: open the latest review', visible: true }).catch(() => null)
  /** Agent terminals that need the person (waiting for input, or stopped without their review), by terminal.
   *  The item shows the most urgent (blocked first, then the newest) and how many more; editors' reports don't
   *  cover it, and each click opens one of them, the most urgent first. */
  type Call = { head: string; how: string; blocked: boolean; at: number }
  const calls = new Map<string, Call>()
  /** Each running agent job's own progress notice, by job: the item goes back to the newest once nothing needs the person. */
  const busies = new Map<string, () => Promise<string>>()
  const queue = () => [...calls.entries()].sort(([, a], [, b]) => Number(b.blocked) - Number(a.blocked) || b.at - a.at)
  const paint = async () => {
    const [top, ...rest] = queue()
    if (!top) return void (await ([...busies.values()].at(-1)?.() ?? plain()))
    const tip = [top[1].how, ...rest.map(([, c]) => `· ${c.head}`)].join('\n')
    await notice(rest.length ? t('statusbar.more', { text: top[1].head, n: rest.length }) : top[1].head, tip, 'warning')
  }
  const release = (terminalId?: string) => {
    if (terminalId && calls.delete(terminalId)) void paint()
  }
  orca.panels.handle('review.status', async (input, { panel }) => {
    const { text, tone, tooltip, locale, review } = unpack(input, panel.id, 'review.status')
    if (locale) setLocale(locale)
    if (review) {
      // A closed tab's report never comes again: dropped once it no longer counts.
      for (const [k, r] of reports) if (Date.now() - r.at >= STATUS_TTL_MS) reports.delete(k)
      reports.set(panel.id, { panel: panel.id, at: Date.now(), review })
      // Awaited: what the review holds now is the baseline before this report answers, so news right after it counts.
      await watch(review, panel.id).catch((e: unknown) => orca.log(`watch: ${String(e)}`))
      const ws = await resolveWorkspace(orca).catch(() => undefined)
      if (!ws || !inside(review.workspacePath, ws)) return { ok: true as const }
    }
    if (calls.size) return { ok: true as const }
    await orca.host.call('statusBar.update', { id: STATUS_ITEM, text, tone, tooltip: tooltip ?? text, visible: true })
    // Its editor stops reporting (closed, hidden, worker reloaded): the item goes back to its plain self.
    if (expiry) clearTimeout(expiry)
    expiry = setTimeout(() => void (calls.size || plain()), STATUS_TTL_MS)
    return { ok: true as const }
  })

  // Notifications while the person is elsewhere: every review an editor reported this session, by file,
  // with the answers and fixes already seen (or told), read again on each agent status change in its workspace.
  type Watched = { key: string; /** The tabs' entries in `watching` that resolved to this file. */ tabs: Set<string>; ws: Workspace; title: string; marks: Marks; busy: Promise<void> }
  const watched = new Map<string, Watched>()
  /** Each tab's report key (panel and review), being resolved or watched: a report repeats every 30 s and its file is looked
   *  up once. By tab, since two tabs of one review can be bound to two copies. */
  const watching = new Set<string>()
  const keyOf = (r: Report['review']) => [r.workspacePath ?? '', r.id ?? '', r.title, ...[...r.findingIds].sort()].join('\n')
  async function watch(review: Report['review'], panel: string) {
    const key = keyOf(review)
    const tab = `${panel}\n${key}`
    if (watching.has(tab)) return
    watching.add(tab)
    // The tab's bound file only (tabFile): unbound or lagging, it is tried again on the next report (the report asks no rebind).
    const at = await tabFile(panel, review.tags, false).catch(() => undefined)
    const { file, ws } = at ?? {}
    const r = file && parseReview(await readFile(file, 'utf8').catch(() => ''))
    if (!ws || !file || !r || !r.ok) return void watching.delete(tab)
    const had = watched.get(file)
    if (had) watched.delete(file)
    // Already watched under another key or tab: its marks stay, so news not yet told is not taken as seen.
    watched.set(file, { key, tabs: new Set([...(had?.tabs ?? []), tab]), ws, title: review.title, marks: had?.marks ?? marksOf(r.review), busy: had?.busy ?? Promise.resolve() })
    // shortcut: keeps the 20 most recently registered reviews; raise it if people juggle more.
    if (watched.size > 20) {
      const [old, w] = watched.entries().next().value!
      watched.delete(old)
      for (const x of w.tabs) watching.delete(x)
    }
  }
  /** Whether the person is on this review now: its workspace is focused and its editor is the one that reported
   *  last (a visible editor reports every 30 s; a tab switched away stops). Without a key, the workspace is enough. */
  const looking = async (ws: Workspace, key?: string) => {
    const focused = await resolveWorkspace(orca).catch(() => undefined)
    if (focused?.id !== ws.id) return false
    if (key === undefined) return true
    const last = [...reports.values()].sort((a, b) => b.at - a.at)[0]
    return !!last && Date.now() - last.at < LOOK_MS && keyOf(last.review) === key
  }
  /** One desktop notification. notifications.show takes only a title and body: no click action. */
  const show = (ws: Workspace, head: string, review: string) =>
    orca.host.call('notifications.show', { title: head, body: t('notify.body', { review, workspace: ws.name }) }).catch((e: Error) => orca.log(`notification not shown: ${e.message}`))
  const recheck = (file: string, w: Watched) =>
    (w.busy = w.busy.then(async () => {
      const r = parseReview(await readFile(file, 'utf8').catch(() => ''))
      if (!r.ok) return
      const now = marksOf(r.review)
      const news = newsSince(w.marks, now)
      w.marks = now
      // One per change, naming both when a fix and answers land together.
      const head = [news.fixes ? t('notify.fixed', { n: news.fixes }) : '', news.answers ? t('notify.answered', { n: news.answers }) : ''].filter(Boolean).join(' · ')
      if (head && !(await looking(w.ws, w.key))) await show(w.ws, head, w.title)
    }).catch((e: unknown) => orca.log(`notify ${file}: ${String(e)}`)))
  const statusSub = orca.events.on('agent.status.changed', (e) => {
    for (const [file, w] of watched) if (inWorkspace(w.ws.id)(e)) void recheck(file, w)
  })
  life.signal.addEventListener('abort', () => statusSub.dispose(), { once: true })

  /** The workspace a tab's git and file reads run in: the one it names (its bound one, else its file's own), never the
   *  focused one. A tab with neither has a refused bind, which the tab shows with its 다시 시도: no search per read. */
  const tabWs = (workspacePath: string | undefined) => (workspacePath !== undefined ? resolveWorkspace(orca, workspacePath) : Promise.reject(new Error(coded('handoff.rebind'))))
  orca.panels.handle('review.refreshDiff', async ({ workspacePath, base, head }) => {
    const ws = await tabWs(workspacePath)
    return partsOf({ files: await gitDiff(ws.path, base, head) })
  })
  orca.panels.handle('answer.part', ({ token, offset }) => partOf(token, offset))

  orca.panels.handle('delta.snap', async ({ workspacePath }) => ({ snap: await gitSnapshot((await tabWs(workspacePath)).path) }))
  orca.panels.handle('delta.changes', async ({ workspacePath, snap, to }) => partsOf({ files: capFiles(await gitChangedSince((await tabWs(workspacePath)).path, snap, to)) }))
  orca.panels.handle('checks.pr', async ({ workspacePath, head, github }) => {
    const r = await ghPrChecks((await tabWs(workspacePath)).path, head, github)
    return { available: r.available, ...(r.reason ? { reason: r.reason } : {}), ...(r.sha ? { sha: r.sha } : {}), items: r.json ? ghChecks(r.json) : [] }
  })

  orca.panels.handle('file.read', async ({ workspacePath, ref, path }) => {
    const ws = await tabWs(workspacePath)
    // gitShow reads up to 8 MiB; Orca refuses an answer over 1 MiB: a big file crosses in parts.
    return partsOf({ text: await gitShow(ws.path, ref, path) })
  })

  // One handoff per review file at a time: a second press joins the first. It ends as `handoff.done`, since
  // waiting for the save can outlast a request.
  const handoffs = new Map<string, Promise<HandoffResult>>()
  const claimed = new Set<string>()
  /** The local workspace a file belongs to: the deepest that holds it (a worktree nested in another is its own). */
  const ownerOf = async (file: string) => {
    const { workspaces } = await orca.host.call('workspace.list')
    return workspaces.filter(isLocal).filter((w) => isInside(w.path, file)).sort((a, b) => b.path.length - a.path.length)[0]
  }
  // The file each tab is bound to, by panel id, with its real path and the review it showed. The one owner of a tab's binding
  // on this side; the editor's is bindHome (editor/main.ts). Its states and what moves them:
  //   unbound (no entry: never bound, a restarted worker, a first bind refused) → a request is refused (handoff.rebind) and
  //     the tab asked to bind again (review.rebind), to the file it kept, if any;
  //   bound → a request is served from this file only, while the tab's text is the file's; a tab behind a write it has not
  //     shown yet is refused for now (handoff.notThisFile), the binding unchanged;
  //   lost (the file is gone, moved, or resolves elsewhere: reach) → handoff.reopen, the tab asked to bind again so it shows
  //     why; never served from elsewhere.
  // Only review.bind sets an entry, and only for a file it reached that holds the tab's text: no search can land on another copy.
  const boundFiles = new Map<string, { file: string; real: string; review: string }>()
  /** Which review a tab shows, as review.bind names it: a binding left by a closed tab of another review is not this one's. */
  const reviewKey = (title: string, findingIds: readonly string[], id: string | undefined) => (id !== undefined ? `id ${id}` : `${title}\n${[...findingIds].sort().join('\n')}`)
  /** `file` as a tab's file: a local workspace holds it, and its real path is inside that workspace's real path (and the
   *  one bound, given `real`). Otherwise handoff.reopen. */
  async function reach(file: string, real?: string) {
    const reopen = () => new Error(coded('handoff.reopen', { files: file }))
    const ws = isAbsolute(file) && resolve(file) === file && file.endsWith('.orcareview') ? await ownerOf(file) : undefined
    const now = ws && (await realpath(file).catch(() => undefined))
    const home = ws && (await realpath(ws.path).catch(() => undefined))
    if (!ws || !now || !home || !isInside(home, now) || (real !== undefined && now !== real)) throw reopen()
    const text = await readFile(now, 'utf8').catch(() => undefined)
    if (text === undefined) throw reopen()
    return { ws, real: now, text }
  }
  /** The tab's bound file and its workspace, while the tab shows the file's text. `tell`: a tab with no binding, or a lost
   *  one, is asked to bind again (review.rebind), so it shows the outcome; the status report does not ask (every 30 s). */
  async function tabFile(panel: string, tags: string[] | undefined, tell = true) {
    if (!tags) throw new Error(coded('handoff.olderTab')) // a tab from a build that sends no tags: only a reload helps
    const bound = boundFiles.get(panel)
    try {
      if (!bound) throw new Error(coded('handoff.rebind'))
      const { ws, text } = await reach(bound.file, bound.real)
      // The tab's text is not the file's: an agent write the tab has not shown yet (or a change since). Refused, not guessed.
      if (!tags.includes(textTag(text))) throw new Error(coded('handoff.notThisFile', { files: bound.file }))
      return { file: bound.file, ws }
    } catch (e) {
      if (tell && ['handoff.rebind', 'handoff.reopen'].includes(codeOf((e as Error).message) ?? '')) orca.panels.post('review.rebind', {}, { panel })
      throw e
    }
  }
  // Where the editor's file lives, found once when it opens (by its text, a tie of identical copies going to the focused
  // workspace): every later request of the tab uses this file, so moving the focus never moves the review's git, checks or
  // files. `rebound`: the file the tab kept from its last bind, the only place looked at then.
  orca.panels.handle('review.bind', async (input, { panel }) => {
    const { title, findingIds, workspacePath, id, tags, rebound } = unpack(input, panel.id, 'review.bind')
    // A tab bound before: the file this worker bound it to (a reloaded frame forgets it, the panel id stays while the tab
    // is open), else the one the tab kept (a restarted worker forgets it). That exact file, or nothing: never a search, which
    // could land on another copy. Gone or moved: the person reopens it.
    const review = reviewKey(title, findingIds, id)
    const mapped = boundFiles.get(panel.id)
    const kept = mapped ?? (rebound !== undefined ? { file: rebound, real: undefined } : undefined)
    // A closed tab's binding, of another review, whose file is gone: this tab is found like a new one.
    const got = kept && (await reach(kept.file, kept.real).catch((e: unknown) => (mapped && mapped.review !== review ? undefined : Promise.reject(e))))
    if (kept && !got) boundFiles.delete(panel.id)
    if (kept && got) {
      const { ws, real, text } = got
      // The tab's text: this file, though an id-less review's title or findings may have changed since its last bind.
      if (tags?.includes(textTag(text))) {
        boundFiles.set(panel.id, { file: kept.file, real, review })
        return { workspacePath: ws.path, gen: WORKER_GEN, file: kept.file }
      }
      // The same review with another text: a write the tab has not shown yet. It binds once it has (the editor waits briefly).
      const r = parseReview(text)
      const same = mapped ? mapped.review === review : r.ok && reviewKey(r.review.title, r.review.findings.map((f) => f.id), id === undefined ? undefined : r.review.id) === review
      if (same) throw new Error(coded('handoff.notThisFile', { files: kept.file }))
      if (!mapped) throw new Error(coded('handoff.reopen', { files: kept.file })) // the kept file holds another review now
      boundFiles.delete(panel.id) // a closed tab's binding, of another review: this tab is found like a new one
    }
    const local = (await orca.host.call('workspace.list')).workspaces.filter(isLocal)
    const focused = await resolveWorkspace(orca).then((w) => w.path, () => undefined)
    const file = await findReviewFile(local.map((w) => w.path), title, findingIds, id, tags, focused ? { focused } : {})
    // Not found on this machine: a remote workspace says so instead of "no file".
    if (!file) throw await resolveWorkspace(orca, workspacePath).then(() => new Error(coded('handoff.noFile')), (e: Error) => (codeOf(e.message) === 'workspace.remote' ? e : new Error(coded('handoff.noFile'))))
    const { ws, real } = await reach(file)
    boundFiles.set(panel.id, { file, real, review })
    // shortcut: keeps the 100 most recently bound tabs; a closed tab's entry is never told, raise it if people keep more open.
    if (boundFiles.size > 100) boundFiles.delete(boundFiles.keys().next().value!)
    if (relative(ws.path, file).startsWith(REVIEWS)) await excludeReviews(ws.path, (m) => orca.log(m))
    return { workspacePath: ws.path, gen: WORKER_GEN, file }
  })
  // The file's text as it is on disk: the editor puts its tab back to it before the hand-off writes.
  orca.panels.handle('review.diskText', async ({ tags }, { panel }) => partsOf({ text: await readFile((await tabFile(panel.id, tags)).file, 'utf8') }))
  orca.panels.handle('upload.part', (input, { panel }) => uploadPart(panel.id, input))
  orca.panels.handle('review.handoff', async (input, { panel }) => {
    const { tags, submitted, again, resend: resendUnknown } = unpack(input, panel.id, 'review.handoff')
    const { file, ws } = await tabFile(panel.id, tags)
    // Idempotent: a double click, a key repeat or a second window never sends twice. Checked and claimed in
    // one tick (no await between), then the same decisions as the recorded hand-off are refused too.
    if (handoffs.has(file) || claimed.has(file)) throw new Error(coded('handoff.duplicate'))
    claimed.add(file)
    try {
      const sub = submitted ? parseReview(submitted.text) : undefined
      const disk = parseReview(await readFile(file, 'utf8').catch(() => ''))
      if (sub?.ok && disk.ok && disk.review.handoff && !resend(sub.review, disk.review.handoff.key).changed) throw new Error(coded('handoff.duplicate'))
      // Written here, so the agent reads the decisions without ⌘S; always, since the editor already put its tab back.
      if (submitted) {
        await writeSubmitted(file, submitted.text, submitted.base)
      }
      const fixAgent = await fixAgentSetting()
      const to = { panel: panel.id }
      const inFocus = () => resolveWorkspace(orca).then((w) => w.id === ws.id, () => false)
      let waitingOn: string | undefined
      const say = (text: string, wait?: { terminalId: string; agent: string }) => {
        orca.panels.post('handoff.progress', { text, ...(wait ? { terminalId: wait.terminalId } : {}) }, to)
        if (wait) void callFor(ws, (waitingOn = wait.terminalId), t('agent.blocked', { agent: wait.agent }), t('agent.blockedHow'), true)
      }
      // The dismissals and choices of the file as handed over (this tab's merged submission, or what an older tab saved) go to the
      // branch's decision ledger, with the branch's commit as the decision commit, keyed as review_get_decisions keys them: by the
      // file name when the review has no id.
      const record = (r: Review) => recordDecisions(ws.path, { ...r, id: r.id ?? basename(file).replace(/\.orcareview$/, '') }).catch((e: Error) => orca.log(`ledger not written: ${e.message}`))
      const job = handOff(orca, ws, file, { fixAgent, focused: inFocus, say, record, ...(again ? { again } : submitted ? {} : { older: true }), ...(resendUnknown ? { resend: true } : {}) })
      handoffs.set(file, job)
      void job.catch(() => null).finally(() => release(waitingOn))
      job.then(
        (result) => (orca.log(`handoff ${result.path} → ${result.agent} ${result.terminalId}${result.already ? ' (already)' : ''}`), orca.panels.post('handoff.done', { result }, to)),
        (e: Error) => (orca.log(`handoff failed: ${e.message}`), orca.panels.post('handoff.done', { error: e.message }, to))
      ).finally(() => handoffs.delete(file))
    } finally {
      // From here the in-flight job guards it.
      claimed.delete(file)
    }
    return { file, gen: WORKER_GEN }
  })

  orca.panels.handle('review.focusTerminal', ({ terminalId }) => orca.host.call('terminal.focus', { terminalId }))

  /** Says it on the status item: the command's return text is not shown to the person. */
  const notice = async (text: string, tooltip: string, icon: 'info' | 'bot' | 'warning' | 'refresh', tone: 'neutral' | 'warning' = 'warning') => {
    await orca.host.call('statusBar.update', { id: STATUS_ITEM, text, icon, tone, tooltip, visible: true }).catch((e: Error) => orca.log(`status item not updated: ${e.message}`))
    return `${text}. ${tooltip}`
  }
  /** An agent needs the person: the item says so until its click opens the terminal, and a desktop
   *  notification when they are elsewhere (it can't carry a click action, so it says where to go). */
  async function callFor(ws: Workspace, terminalId: string, head: string, how: string, blocked: boolean) {
    calls.set(terminalId, { head, how, blocked, at: Date.now() })
    await paint()
    if (!(await looking(ws))) await orca.host.call('notifications.show', { title: head, body: `${how} (${ws.name})` }).catch((e: Error) => orca.log(`notification not shown: ${e.message}`))
  }

  /** Agent jobs that end in a new review file (a Markdown self-review turned into one, a re-review), by that file's
   *  path: two worktrees at the same head ask for the same review id, each in its own folder. */
  const jobs = new Map<string, Promise<void>>()
  const exists = (path: string) => stat(path).then(() => true, () => false)
  const fixAgentSetting = () => orca.settings.get('fixAgent').then((v) => (typeof v === 'string' && v.trim() ? v.trim() : 'claude'), () => 'claude')
  /** Gets `prompt` to the agent (deliver's rules), then opens `rel` once the agent has written it. Once per id. */
  async function agentJob(ws: Workspace, id: string, prompt: string, who: Pick<DeliverOptions, 'sessionId' | 'agent' | 'anyLive'>, what: string, o: { busy: () => Promise<string>; opened?: { head: string; review: string }; ended?: (error?: string) => void }) {
    const rel = join(REVIEWS, `${id}.orcareview`)
    const key = join(ws.path, rel)
    // Checked and set with no await between: a second click while the first is still starting adds no second job.
    // The second asker is told when the one job ends, too.
    const running = jobs.get(key)
    if (running) return void running.then(() => o.ended?.(), (e: Error) => o.ended?.(e.message))
    const focused = () => resolveWorkspace(orca).then((w) => w.id === ws.id, () => false)
    let term: string | undefined
    /** Set once the person has been told why it ended (with the way to its terminal). */
    let told = false
    const job = (async () => {
      // An agent writes the review with review_create and then ends its turn: each status change of an
      // agent in the workspace looks at once (the 15 s fallback: see agentWaiter in handoff.ts).
      // The agent's own terminal too: Orca may not tie its pane to a workspace.
      const waiter = agentWaiter(orca, (e) => inWorkspace(ws.id, term)(e))
      const signal = life.signal
      signal.addEventListener('abort', waiter.dispose)
      // The session waits for an answer before it can take the prompt: said at once, not after 15 minutes.
      let waitedOn: string | undefined
      try {
        const say = (_: string, w?: { terminalId: string; agent: string }) => void (w && callFor(ws, (waitedOn = w.terminalId), t('agent.blocked', { agent: w.agent }), t('agent.blockedHow'), true))
        const sent = await deliver(orca, ws, prompt, { fixAgent: await fixAgentSetting(), focused, say, ...who })
        release(waitedOn)
        term = sent.terminalId
        const agent = sent.agent
        orca.log(`${what} → ${agent} ${term} (${sent.path}), waiting for ${rel}`)
        /** Says why there is no review yet: the agent's last lines, and its terminal on the item's next click. */
        const tell = async (key: 'agent.stopped' | 'agent.exited' | 'agent.timeout') => {
          const tail = (await tailOf(orca, term!)) || 'none'
          await callFor(ws, term!, t(key, { agent }), t('agent.stoppedHow', { tail }), false)
          return coded('agent.gaveUp', { what: coded(key, { agent }), how: coded('agent.stoppedHow', { tail }) })
        }
        const giveUp = async (key: 'agent.exited' | 'agent.timeout') => {
          const why = await tell(key)
          told = true
          throw new Error(why)
        }
        // Its state as Orca sees it: seen once (so a missing row means it exited), working since the prompt, idle
        // since when (a queued prompt starts within seconds of the turn before it ending), and what the item says.
        let seen = false
        let worked = false
        let idleAt = 0
        let said: 'blocked' | 'stopped' | undefined
        // Back to the job's progress, unless another agent still needs the person (paint shows that first).
        const unsay = () => {
          said = undefined
          release(term)
        }
        for (const end = Date.now() + 30 * 60_000; Date.now() < end && !signal.aborted; await waiter.next(idleAt && !said ? 5_000 : 15_000)) {
          if (await exists(join(ws.path, rel))) {
            release(term)
            // Asked before the open, which shows the workspace and so would always count as looking.
            const away = o.opened && !(await looking(ws))
            await openInEditor(orca, ws, rel)
            if (away && o.opened) await show(ws, o.opened.head, o.opened.review)
            return
          }
          // A failed look says nothing about the agent.
          const list = await orca.host.call('agents.list', { workspaceId: ws.id }).catch(() => undefined)
          if (!list) continue
          const a = list.agents.find((x) => x.terminalId === term)
          seen ||= !!a
          if (seen && !a) await giveUp('agent.exited')
          if (a && ASKS.has(a.state)) {
            if (said !== 'blocked') await callFor(ws, term, t('agent.blocked', { agent }), t('agent.blockedHow'), true)
            said = 'blocked'
            continue
          }
          if (a?.state === 'working') {
            worked = true
            idleAt = 0
            if (said) unsay()
            continue
          }
          if (said === 'blocked') unsay()
          // Its turn ended without the file: said once, and the wait goes on (the file may still come).
          if (a && worked && !said) {
            idleAt ||= Date.now()
            if (Date.now() - idleAt >= 10_000) (said = 'stopped'), await tell('agent.stopped')
          }
        }
        if (!signal.aborted) await giveUp('agent.timeout')
      } finally {
        // A delivery that failed while the session was blocked leaves no call behind.
        release(waitedOn)
        signal.removeEventListener('abort', waiter.dispose)
        waiter.dispose()
      }
    })()
    jobs.set(key, job)
    busies.set(key, o.busy)
    job.then(
      () => o.ended?.(),
      async (e: Error) => {
        orca.log(`${what} failed: ${e.message}`)
        o.ended?.(e.message)
        if (!told) await notice(t('statusbar.failed'), textOf(e.message), 'warning')
      }
    ).finally(() => (jobs.delete(key), busies.delete(key)))
  }

  /** Hands a Markdown-only self-review to an agent in `ws` (once per target and head) and opens the review it creates. */
  async function convert(ws: Workspace, md: NonNullable<Awaited<ReturnType<typeof latestSelfMarkdown>>>): Promise<string> {
    const head = (await gitHead(ws.path)).slice(0, 12)
    const id = `self-review-${md.target.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 50)}${head ? `-${head}` : ''}`
    const rel = join(REVIEWS, `${id}.orcareview`)
    const busy = () => notice(t('statusbar.converting'), t('statusbar.convertingHow', { target: md.target }), 'bot', 'neutral')
    if (jobs.has(join(ws.path, rel))) return busy()
    if (await exists(join(ws.path, rel))) {
      await openInEditor(orca, ws, rel)
      return `Opened ${rel}`
    }
    await agentJob(ws, id, CONVERT_PROMPT(relative(ws.path, md.dir), md.files, id), { anyLive: true }, `self-review ${md.target}`, { busy })
    return busy()
  }

  /** Re-reviews in flight, by the earlier round's file: its editor and the status item say so meanwhile. */
  const again = new Map<string, { out: string; panels: Set<string> }>()
  const reviewingNotice = () => notice(t('again.busy'), t('again.busyHow'), 'bot', 'neutral')
  /** 다시 리뷰 요청: the agent session that made `file` reviews HEAD again as a new round (once at a time). */
  async function reviewAgain(ws: Workspace, file: string, panel?: string): Promise<string> {
    const pending = again.get(file)
    // Another tab pressing it meanwhile is told when it ends too.
    if (pending && jobs.has(pending.out)) return (panel && pending.panels.add(panel), reviewingNotice())
    const parsed = parseReview(await readFile(file, 'utf8'))
    if (!parsed.ok) throw new Error(parsed.errors[0])
    const prev = parsed.review
    const previous = prev.id ?? basename(file).replace(/\.orcareview$/, '')
    // Same base name, the new head: self-review-pr-2042-0118077b9695 → self-review-pr-2042-81dbea94f…, -2, -3 on the same head.
    const stem = previous.replace(/-r\d+$/, '').replace(/-[0-9a-f]{12}$/, '').slice(0, 60)
    const head = (await gitHead(ws.path)).slice(0, 12)
    let id = head ? `${stem}-${head}` : `${stem}-r2`
    for (let n = 2; id === previous || (await exists(join(ws.path, REVIEWS, `${id}.orcareview`))); n++) id = `${stem}-${head || 'r'}-${n}`
    const by = prev.createdBy
    const panels = new Set(panel ? [panel] : [])
    await agentJob(ws, id, AGAIN_PROMPT(file, id, previous), { ...(by?.sessionId ? { sessionId: by.sessionId } : { anyLive: true }), ...(by?.agent ? { agent: by.agent } : {}) }, `re-review ${previous}`, {
      busy: reviewingNotice,
      opened: { head: t('notify.again'), review: prev.title },
      // The editors that asked show "reviewing again" until told.
      ended: (error) => panels.forEach((p) => orca.panels.post('review.againEnded', error ? { error } : {}, { panel: p }))
    })
    again.set(file, { out: join(ws.path, REVIEWS, `${id}.orcareview`), panels })
    return reviewingNotice()
  }
  orca.panels.handle('review.again', async ({ tags }, { panel }) => {
    const { file, ws } = await tabFile(panel.id, tags)
    await reviewAgain(ws, file, panel.id)
    return { ok: true as const, gen: WORKER_GEN }
  })
  /** The file's round is over: the next click asks for a new one. */
  const doneRound = async (file: string) => {
    const r = parseReview(await readFile(file, 'utf8').catch(() => ''))
    return r.ok && roundDone(r.review)
  }

  // The status item: back to the open review (its tab, the next finding to decide), else the focused
  // workspace's newest review anywhere in it, else a visible notice. Every outcome shows on the item.
  async function openLatest(): Promise<string> {
    // An agent that needs the person (it waits for input, or stopped without its review): its terminal first,
    // the most urgent one; the item then shows the next (a closed terminal is skipped).
    for (const [terminalId] of queue()) {
      const r = await orca.host.call('terminal.focus', { terminalId }).catch(() => undefined)
      if (!r) {
        release(terminalId)
        continue
      }
      // Not shown (a newer focus won): the call stays on the item, and the click goes on to the next one.
      if (!r.focused) continue
      release(terminalId)
      return 'Showing the agent terminal'
    }
    // None was shown but some still need the person: the click was for them, so nothing below runs (no new round).
    if (calls.size) return (await paint(), 'The agent terminal was not shown')
    // A bot chat or nothing has the focus: no workspace to look in. Nothing below leaves the focused one.
    const ws = await resolveWorkspace(orca).catch((e: Error) => e)
    if (ws instanceof Error) return codeOf(ws.message) === 'workspace.remote' ? notice(t('statusbar.remote'), textOf(ws.message), 'info') : notice(t('statusbar.noWorkspace'), t('statusbar.noWorkspaceHow'), 'info')
    // An open review editor whose file is in the focused workspace: back to it and its next finding.
    for (const r of fresh()) {
      if (r.review.workspacePath && !inside(r.review.workspacePath, ws)) continue
      // The tab's bound file or its refusal, which ends the click (never a new round for another review on a guess). One that
      // lost its binding is asked to bind again (tabFile), to the same file only; a moved or gone one then says so on the tab.
      const { file } = await tabFile(r.panel, r.review.tags)
      if (await doneRound(file)) return reviewAgain(ws, file)
      await openInEditor(orca, ws, relative(ws.path, file))
      orca.panels.post('review.focusNext', {}, { panel: r.panel })
      return `Showing ${relative(ws.path, file)}`
    }
    const newest = await newestReviewFile(ws.path)
    const newestAt = newest ? (await stat(newest)).mtimeMs : 0
    // A self-review newer than every review: a report is imported once per report and head; Markdown only goes to an agent.
    const report = await latestSelfReport(ws.path)
    const md = await latestSelfMarkdown(ws.path)
    if (md && md.t > newestAt && md.t > (report?.t ?? 0)) return convert(ws, md)
    if (report && report.t > newestAt) {
      const opened = await openReport(orca, ws, report.file).catch((e: Error) => (orca.log(`self-review import failed: ${e.message}`), undefined))
      if (opened) return opened
    }
    if (newest) {
      await openInEditor(orca, ws, relative(ws.path, newest))
      // Nothing newer than a finished round: it opens, and the item offers the next round (its next click).
      if (await doneRound(newest)) return notice(t('again.offer'), t('again.offerHow'), 'refresh', 'neutral')
      return `Opened ${relative(ws.path, newest)}`
    }
    // No review of its own: the branch's GitHub PR opens as a GitHub-only review.
    const pr = await branchPrOf(ws.path)
    if (pr) return `Opened ${await openPullRequest(orca, ghDeps, pr, ws.path)}`
    return notice(t('statusbar.none'), t(ws.kind === 'folder' ? 'statusbar.noneFolder' : 'statusbar.noneHow'), 'info')
  }
  // Orca's own create (its worktree palette's smart create from a PR, the CLI, a plugin): the PR's review opens.
  orca.hooks.on('workspace.create.after', (e) => {
    void openCreatedPr(orca, ghDeps, e, autoOpened).then(
      (rel) => rel && orca.log(`opened ${rel} for the new workspace ${e.path}`),
      (x: Error) => orca.log(`auto-open for ${e.path} failed: ${x.message}`)
    )
  })

  orca.commands.register('review.openLatest', () =>
    openLatest().catch((e: Error) => (orca.log(`open latest failed: ${e.message}`), notice(t('statusbar.failed'), textOf(e.message), 'warning')))
  )

  // Verdict: open pull request…: a URL argument opens it at once; from the palette (no argument) a small
  // form opens in the review editor, where the URL is pasted.
  orca.commands.register('review.openPr', async (args) => {
    const url = typeof args === 'string' ? args : typeof (args as { url?: unknown } | null)?.url === 'string' ? (args as { url: string }).url : ''
    try {
      const ws = await resolveWorkspace(orca)
      const ref = url ? await resolvePrInput(url, async () => ws.path).catch((e: Error) => e) : undefined
      if (ref instanceof Error) return notice(textOf(ref.message), url, 'warning')
      if (ref) return `Opened ${await openPullRequest(orca, ghDeps, ref, ws.path)}`
      const rel = join(REVIEWS, 'open-pull-request.orcareview')
      // A checkout may link .orca, reviews or the form itself elsewhere: write in the real folder only, and replace a link, never follow it.
      await writeAtomic(join(await realReviewsDir(ws.path), 'open-pull-request.orcareview'), JSON.stringify({ verdict: 'open-pull-request' }) + '\n')
      await openInEditor(orca, ws, rel)
      return `Opened ${rel}`
    } catch (e) {
      orca.log(`open pull request failed: ${(e as Error).message}`)
      return notice(t('statusbar.failed'), textOf((e as Error).message), 'warning')
    }
  })

  orca.commands.register('review.finish', () => {
    orca.panels.post('review.finish', {})
    return 'Showing the finish screen in the open review'
  })
}
