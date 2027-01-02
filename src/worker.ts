// The plugin's worker: answers the review editor (open a file, status bar, git diff, hand-off), runs the
// palette commands and waits on agent jobs. The director, explainer and agent sessions' requests are in
// agent-session.ts; everything else is in the request, Orca or the review file.
import { REVIEW_EXT, DATA_DIR, MCP_NAME, MCP_POINTER_PATH, STATUS_PREFIX } from './build.mjs'
import { rememberOwn, writeAtomic } from './ask-reply'
import type { OrcaWorkerApi, PanelRequestContext, PanelsApi } from 'orca/worker'
import type { JsonValue } from 'orca/host'
import { type Named, nameOf, sameReview } from './merge'
import { createHash, randomUUID } from 'node:crypto'
import { access, lstat, mkdir, readdir, readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { gitChangedSince, gitDiff, gitFileAt, gitHead, gitSnapshot, run as git, workspacePath as pathInWorkspace } from './git'
import { type Came, cameText, type CitedFile, ghChecks, isRepoPath, isRepoSlug, isTreePath, label, parseReview, REVIEW_ID_RE, serializeReview, type Review, type ReviewFile, textTag } from './format'
import { AGAIN_NOTE, AGAIN_PROMPT, agentWaiter, CONVERT_PROMPT, deliver, type DeliverOptions, findReviewFile, handOff, holdsReview, inWorkspace, isInside, launch, newestReviewFile, cachedSnapshot, readSnapshot, stillHolds, tailOf, unpack, uploadPart, WORKER_GEN, writeSubmitted } from './handoff'
import { ASKS, IDLE } from './skills'
import { FRAME_KEY } from './protocol'
import { QUESTION_KEY, questionWindows } from './question-wait'
import { codeOf, coded, locale, setLocale, t, text as textOf } from './i18n'
import { cameWith, cameWithBranch, entriesOf, excludeReviews, forAgent, importId, realReviewsDir, recordDecisions, reportId } from './ledger-io'
import { callTool, readReport, updateReview } from '../mcp/tools'
import { citedFileAt, GhError, ghExec, ghPrChecks, GitHub, githubAccount, githubCom, mergeBaseOf, type PrRef, viewerNow } from './github'
import { autoOpened, branchPrOf, githubRequests, openCreatedPr, openPrForm, openPullRequest, openQuietly, resolvePrInput, sweepChanges } from './gh-worker'
import { partNow, partsOf, samePr } from './gh-model'
import { closeRequests, directorRequests, keepChosen, newestTurns, sessionRequests } from './agent-session'
import { marksOf, newsSince, resend, roundDone, type Marks } from './decisions'
import { askRequests } from './pr-ask'
import { sidebarRequests } from './pr-local'
import { reviewRecords } from './storage'
import { FEATURE_GUIDES, guideQueue, type FeatureGuide, type Guides } from './guide'
import { startKey } from './cursor/pr-signals'
import { screenRequests } from './screen-requests'
import { commitTabRequests } from './history-tab'
import { historyRequests } from './line-history'
import { newCodeRequests } from './new-code-requests'
import { symbolRequests } from './symbols'

const STATUS_ITEM = 'review'
/** A review editor's status report counts this long; its editor re-sends every 30 s while visible. */
export const STATUS_TTL_MS = 75_000
/** A report this recent means its editor is on screen: a visible editor reports every 30 s. */
const LOOK_MS = 40_000
const REVIEWS = join('.orca', 'reviews')
/** Each review tab's bound file and real path, by panel id (`orca.storage`), for a reloaded tab and the next worker. */
const BOUND_KEY = 'tabs.bound'
type Workspace = { id: string; name: string; path: string; kind?: 'worktree' | 'folder' }
const trimSlash = (p: string) => p.replace(/[\\/]+$/, '')
const isLocal = (w: { hostId: string | null }) => w.hostId === 'local' || w.hostId === null
/** This machine's row first: a remote workspace can share a path with a local one. */
const pick = <W extends { hostId: string | null }>(rows: W[]) => rows.find(isLocal) ?? rows[0]

/** The workspace a review names by path, or else the focused one. Only workspaces Orca lists on this
 *  machine: the editor never gets to pick an arbitrary folder for git or editor.open. A remote (SSH,
 *  runtime) one is refused by name: git and the review files are read with this machine's node:fs and git,
 *  and the host API has no file or process call that reaches another host. */
async function resolveWorkspace(orca: OrcaWorkerApi, workspacePath?: string, allowRemote = false): Promise<Workspace> {
  const { workspaces } = await orca.host.call('workspace.list')
  const here = <W extends { name: string; hostId: string | null }>(w: W) => {
    if (!allowRemote && !isLocal(w)) throw new Error(coded('workspace.remote', { name: w.name, host: w.hostId ?? '' }))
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
      // With its content's id: cut again later with the same sizes, other lines are another change.
      const cut = { header: `${hk.header} ${createHash('sha256').update(JSON.stringify(hk.lines)).digest('hex').slice(0, 12)}`, lines: [] }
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

/** The targets with a self-review. A name an agent or the person could not be given as one short line is left out, as reviewFiles does. */
const plainName = (n: string) => label(n, 200) === n
const selfTargets = async (dir: string) => (await readdir(dir).catch(() => [] as string[])).filter((n) => !n.endsWith('_prev') && plainName(n))
/** The newest `_workspace/code-review/<target>/10_report.json` (a self-review harness's report), skipping `<target>_prev`. */
export async function latestSelfReport(root: string): Promise<{ file: string; t: number } | undefined> {
  const dir = join(root, '_workspace', 'code-review')
  const found = await Promise.all(
    (await selfTargets(dir)).map(async (n) => {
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
    (await selfTargets(dir)).map(async (target) => {
      const names = await readdir(join(dir, target)).catch(() => [] as string[])
      const files = names.filter((n) => /^\d\d_.*\.md$/.test(n) && plainName(n)).sort().slice(0, 50)
      if (!files.length || names.includes('10_report.json')) return undefined
      const t = Math.max(...(await Promise.all(files.map((n) => stat(join(dir, target, n)).then((x) => x.mtimeMs, () => 0)))))
      return { dir: join(dir, target), target, files, t }
    })
  )
  return found.filter((x) => !!x).sort((a, b) => b!.t - a!.t)[0]
}
/** The review of a report, imported first unless that very report already was. One read: the id is of the text that is imported. */
async function importReport(ws: Workspace, file: string): Promise<{ rel: string; have: boolean }> {
  const { text, data } = await readReport({ workspace: ws.path, path: file }, { cwd: ws.path })
  const id = importId(data, text)
  const rel = join(REVIEWS, `${id}${REVIEW_EXT}`)
  const have = await stat(join(ws.path, rel)).then(() => true, () => false)
  if (!have) await callTool('review_import', { workspace: ws.path, data, id }, { cwd: ws.path })
  return { rel, have }
}

/** Orca starts the manifest's MCP server without a plugin path, so its launcher reads this file to find mcp/server.mjs. */
export const MCP_POINTER = join(homedir(), MCP_POINTER_PATH)
async function recordMcpServer(): Promise<void> {
  // A source checkout never redirects the installed MCP server, including a linked Git worktree.
  if (await lstat(fileURLToPath(new URL('../.git', import.meta.url))).catch(() => undefined)) return
  await mkdir(join(homedir(), DATA_DIR), { recursive: true })
  await writeAtomic(MCP_POINTER, fileURLToPath(new URL('../mcp/server.mjs', import.meta.url)))
}

/** Match JSON's treatment of optional fields without re-encoding large strings or mutating shared state. */
function wireValue<T>(value: T): T {
  if (Array.isArray(value)) return Array.from(value, (item) => wireValue(item ?? null)) as T
  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, wireValue(item)])) as T
  }
  return value
}

/** Orca routes requests and pushes by contribution within a window. Keep review state per frame. */
function editorPanels(panels: PanelsApi): PanelsApi {
  const answer = async (value: unknown) => wireValue((await value) ?? null)
  const questions = questionWindows()
  life.signal.addEventListener('abort', questions.close, { once: true })
  const handle = (name: string, next: (input: unknown, context: PanelRequestContext) => unknown) =>
    panels.handle(name, (input, context) => {
      const data = input as { [FRAME_KEY]?: string; [QUESTION_KEY]?: string } | undefined
      const run = (body: unknown, ctx: PanelRequestContext) => {
        const id = data?.[QUESTION_KEY]
        const accepts = name === 'explain.ask' || name === 'explain.investigate' || name === 'prs.ask' || name === 'director.plan'
        if (accepts && typeof id === 'string' && /^[\w-]{8,80}$/.test(id)) {
          return answer(questions.start(id, ctx, c => next(body, c)))
        }
        return answer(next(body, ctx))
      }
      const frame = data?.[FRAME_KEY]
      if (typeof frame !== 'string' || !/^[A-Za-z0-9-]{8,80}$/.test(frame)) {
        if (context.panel.surface === 'editor' || frame !== undefined) throw new Error(coded('handoff.olderTab'))
        return run(input, context)
      }
      const { [FRAME_KEY]: _, [QUESTION_KEY]: __, ...body } = data!
      return run(body, { ...context, panel: { ...context.panel, id: `${context.panel.id}/${frame}` } })
    })
  const post = (name: string, payload?: JsonValue, options?: { panel?: string }) => {
    const split = options?.panel?.indexOf('/') ?? -1
    if (split < 0) return panels.post(name, wireValue(payload), options)
    const panel = options!.panel!
    panels.post(name, { ...(wireValue(payload) as object), [FRAME_KEY]: panel.slice(split + 1) }, { panel: panel.slice(0, split) })
  }
  const api = { handle: handle as PanelsApi['handle'], post: post as PanelsApi['post'] }
  api.handle('question.wait', ({ id }, { panel, signal }) => questions.wait(panel.id, id, signal))
  api.handle('question.stop', ({ id }, { panel }) => (questions.stop(panel.id, id), { ok: true }))
  return api
}

export default function activate(host: OrcaWorkerApi): void {
  const panels = editorPanels(host.panels)
  const records = reviewRecords(host.storage, {
    log: host.log,
    say: () => (host.log('storage is full: new records are not saved'), panels.post('storage.full', {})),
    tabs: () => tabFiles(),
    read: (file) => readFile(file, 'utf8')
  })
  const orca = { ...host, panels, storage: { ...host.storage, set: records.set } }
  orca.panels.handle('gh.isPrLauncher', (_, { panel }) => panel.contributionId === 'pr-launcher')
  const welcomeKey = 'welcome.seen'
  const welcomeRead = Promise.all([orca.storage.keys(), orca.storage.get(welcomeKey)]).then(([keys, value]) => ({
    keys,
    seen: value === true,
    used: keys.some((key) => [BOUND_KEY, 'skills.drives', 'director.prWarm', 'openPrMode', 'gh.recent'].includes(key) ||
      key.startsWith('view:') || key.startsWith('draft:'))
  }))
  const guides = guideQueue(orca.storage, welcomeRead)
  const guideTaken = (id: string, state: Guides | null, used?: FeatureGuide) => orca.panels.post('guide.claimed', { owner: id.slice(id.lastIndexOf('/') + 1), state, used })
  orca.panels.handle('guide.state', async () => ({ state: await guides.state() }))
  orca.panels.handle('guide.claim', async ({ first, feature }, { panel }) => {
    if (feature !== undefined && !FEATURE_GUIDES.includes(feature)) return { state: await guides.state(), accepted: false }
    const claim = await guides.claim(first === true, feature)
    if (claim.accepted) guideTaken(panel.id, claim.state)
    return claim
  })
  orca.panels.handle('guide.used', async ({ first, feature }, { panel }) => {
    if (feature !== undefined && !FEATURE_GUIDES.includes(feature)) return
    const claim = await guides.used(first === true, feature)
    if (claim.accepted) guideTaken(panel.id, claim.state, feature)
  })
  const eligible = welcomeRead.then(async ({ seen, used }) => {
    if (seen) return false
    // Orca returns an empty key list for an unreadable store. A write then fails; false keeps the next start eligible.
    await orca.storage.set(welcomeKey, used)
    return !used
  }).catch((e: unknown) => (orca.log(`welcome storage: ${String(e)}`), false))
  let welcomeShown = false
  let openingWelcome: Promise<boolean> | undefined
  function openWelcome(ws: Workspace, manual = false): Promise<boolean> {
    if (openingWelcome) return openingWelcome
    openingWelcome = (async () => {
      const auto = await eligible
      if (!manual && (!auto || welcomeShown)) return false
      await openPrForm(orca, manual ? (home, rel) => openInEditor(orca, home, rel) : openQuietly(orca), ws, undefined, true)
      welcomeShown = true
      await orca.storage.set(welcomeKey, true).catch((e: unknown) => orca.log(`welcome storage: ${String(e)}`))
      return true
    })().finally(() => { openingWelcome = undefined })
    return openingWelcome
  }
  // Orca's plugin host supplies the profile path on Node and Bun. Its test runner sets ORCA_PLUGIN_TEST_ROOT.
  if (process.env.ORCA_USER_DATA_PATH && !process.env.ORCA_PLUGIN_TEST_ROOT && !process.env.VERDICT_SKIP_MCP_POINTER && MCP_POINTER_PATH) void recordMcpServer().catch((e: Error) => console.warn(`${MCP_NAME}: could not write ${MCP_POINTER}: ${e.message}`))
  // Until an editor reports Orca's language: the system's (unless already set, as tests do).
  if (locale() === 'en') setLocale(Intl.DateTimeFormat().resolvedOptions().locale)
  const ghDeps = { resolveWorkspace: (p?: string) => resolveWorkspace(orca, p), openInEditor: (ws: Workspace, rel: string) => openInEditor(orca, ws, rel), tabWs: (panel: string, tell?: boolean) => tabWs(panel, tell), tabPath: (panel: string) => tabAt(panel, false, reach).then(({ real }) => real), peekWorkspace, focusedWorkspace, existingPr, openedElsewhere, opened: (ref: PrRef) => noteSidebarReview.opened(ref) }
  // Editors left open across a restart still wait for events of jobs this worker never had.
  orca.panels.post('worker.started', { gen: WORKER_GEN })
  // Only the exact bytes written by session bookkeeping can follow a known tag. An agent or editor
  // write breaks the chain even if it lands between the initial tab check and the worker's write.
  const sessionWrites = new Map<string, { current: string; previous: string[] }>()
  const sessionWrite: typeof updateReview = (file, change, read) => updateReview(file, change, read, (raw, saved) => {
    const before = textTag(raw)
    const current = textTag(serializeReview(saved))
    if (before === current) return
    const last = sessionWrites.get(file)
    const previous = last?.current === before ? [...last.previous, before] : [before]
    sessionWrites.delete(file)
    // shortcut: keep the last 32 session writes per file, across the 500 most recently written reviews.
    sessionWrites.set(file, { current, previous: previous.slice(-32) })
    while (sessionWrites.size > 500) sessionWrites.delete(sessionWrites.keys().next().value!)
  })
  const sessionDeps = { ...ghDeps, peekWorkspace, tabFile: (panel: string, tags: string[] | undefined) => tabFile(panel, tags), sessionWrite, shares: records.shares }
  directorRequests(orca, sessionDeps)
  const noteSidebarReview = sidebarRequests(orca, (ref, path, as) => openPullRequest(orca, ghDeps, ref, path, as))
  life.signal.addEventListener('abort', askRequests(orca), { once: true })
  const { drafts } = githubRequests(orca, ghDeps, noteSidebarReview.reviewed)
  void drafts.resume()
  void sweepChanges(orca).catch((e: unknown) => orca.log(`change records: ${String(e)}`)).then(() => records.free())
  const { adopt, watchAgain, target, launching } = sessionRequests(orca, sessionDeps, life.signal)

  orca.panels.handle('review.openFile', async ({ path, shown }, { panel }) => {
    if (!isRepoPath(path)) throw new Error('path must be relative to the workspace')
    const ws = await tabWs(panel.id)
    const inside = await pathInWorkspace(ws.path, path)
    // A link may lead out of it. What is not there is told below, or by Orca.
    const [top, real] = await Promise.all([ws.path, join(ws.path, inside ?? '')].map((x) => realpath(x).catch(() => undefined)))
    const way = top && real && relative(top, real)
    if (!inside || (way && (way.split(/[\\/]/)[0] === '..' || isAbsolute(way)))) throw new Error(coded('error.outsideWorkspace', { path, workspace: ws.name }))
    if (shown !== undefined) {
      // The checkout may be on another commit, or this may be a workspace without the reviewed code at all.
      const text = await readFile(join(ws.path, inside), 'utf8').catch((e: { code?: string }) => (e.code === 'ENOENT' || e.code === 'ENOTDIR' ? undefined : Promise.reject(e)))
      if (text === undefined || textTag(text.replace(/\r\n/g, '\n')) !== shown) return { opened: false as const, disk: text === undefined ? 'missing' as const : 'differs' as const }
    }
    await openInEditor(orca, ws, inside)
    return { opened: true as const }
  })

  // Each review editor's last report, by panel. Orca sends no "editor closed" and keeps restored tabs of
  // hidden workspaces mounted, so a report counts only while its editor keeps sending (a heartbeat every
  // 30 s while visible) and only for the focused workspace: another workspace's review never shows or wins.
  type Report = { panel: string; at: number; review: { title: string; findingIds: string[]; id?: string; tags?: string[] } }
  const reports = new Map<string, Report>()
  const fresh = () => [...reports.values()].filter((r) => Date.now() - r.at < STATUS_TTL_MS).sort((a, b) => b.at - a.at)
  let expiry: ReturnType<typeof setTimeout> | undefined
  life.signal.addEventListener('abort', () => clearTimeout(expiry), { once: true })
  const plain = () => orca.host.call('statusBar.update', { id: STATUS_ITEM, text: STATUS_PREFIX + 'Review', icon: 'check', tone: 'neutral', tooltip: STATUS_PREFIX + 'Verdict: open the latest review', visible: true }).catch(() => null)
  /** Agent terminals that need the person (waiting for input, or stopped without their review), by terminal.
   *  The item shows the most urgent (blocked first, then the newest) and how many more; editors' reports don't
   *  cover it, and each click opens one of them, the most urgent first. */
  type Call = { head: string; how: string; blocked: boolean; at: number }
  const calls = new Map<string, Call>()
  /** Each running agent job's own progress notice, by job: the item goes back to the newest once nothing needs the person. */
  const busies = new Map<string, () => Promise<string>>()
  /** The last progress an open review put on the item, until its report runs out: what it goes back to with no agent on it. */
  let painted: (() => Promise<unknown>) | undefined
  const queue = () => [...calls.entries()].sort(([, a], [, b]) => Number(b.blocked) - Number(a.blocked) || b.at - a.at)
  const paint = async () => {
    const [top, ...rest] = queue()
    if (!top) return void (await ([...busies.values()].at(-1) ?? painted ?? plain)())
    const tip = [top[1].how, ...rest.map(([, c]) => `· ${c.head}`)].join('\n')
    await notice(rest.length ? t('statusbar.more', { text: top[1].head, n: rest.length }) : top[1].head, tip, 'warning')
  }
  const notPainted = (e: unknown) => orca.log(`status item not updated: ${String(e)}`)
  const release = (terminalId?: string) => {
    if (terminalId && calls.delete(terminalId)) void paint().catch(notPainted)
  }
  /** By review file, as a tab last asked (review.came): the decisions and comments in it that came with the branch. */
  const cameCounts = new Map<string, Came>()
  orca.panels.handle('review.status', async (input, { panel }) => {
    const { text, tone, tooltip, locale, review } = unpack(input, panel.id, 'review.status')
    if (locale) setLocale(locale)
    if (review) {
      // A closed tab's report never comes again: dropped once it no longer counts.
      for (const [k, r] of reports) if (Date.now() - r.at >= STATUS_TTL_MS) reports.delete(k)
      reports.set(panel.id, { panel: panel.id, at: Date.now(), review })
      // Awaited: what the review holds now is the baseline before this report answers, so news right after it counts.
      await watch(review, panel.id).catch((e: unknown) => orca.log(`watch: ${String(e)}`))
      // Only a tab whose verified file is in the focused workspace speaks on the item.
      const [home, ws] = await Promise.all([tabWs(panel.id, false).catch(() => undefined), resolveWorkspace(orca).catch(() => undefined)])
      if (!home || home.id !== ws?.id) return { ok: true as const }
      drafts.visited(home.id)
    }
    const shown = provenOf(panel.id)?.file ?? ''
    painted = () => {
      const came = cameCounts.get(shown)
      const note = [selfNotes.get(shown), came && cameText(came)].filter(Boolean).join(' ')
      return orca.host.call('statusBar.update', { id: STATUS_ITEM, text: STATUS_PREFIX + text, tone, tooltip: (STATUS_PREFIX + (note ? `${note} ` : '') + (tooltip ?? text)).slice(0, 256), visible: true })
    }
    // Its editor stops reporting (closed, hidden, worker reloaded): the item goes back to a running agent job, or its plain self.
    if (expiry) clearTimeout(expiry)
    expiry = setTimeout(() => ((painted = undefined), void paint().catch(notPainted)), STATUS_TTL_MS)
    if (!calls.size) await paint() // a running job comes before the progress
    return { ok: true as const }
  })

  // Notifications while the person is elsewhere: every review an editor reported this session, by file,
  // with the answers and fixes already seen (or told), read again on each agent status change in its workspace.
  type Watched = { /** The tabs' entries in `watching` that resolved to this file. */ tabs: Set<string>; ws: Workspace; title: string; /** The agent the decisions went to: it may be in another workspace. */ agent?: string; marks: Marks; busy: Promise<void> }
  const watched = new Map<string, Watched>()
  /** Each tab's report key (panel and review), being resolved or watched: a report repeats every 30 s and its file is looked
   *  up once. By tab, since two tabs of one review can be bound to two copies. */
  const watching = new Set<string>()
  const keyOf = (r: Report['review']) => [r.id ?? '', r.title, ...[...r.findingIds].sort()].join('\n')
  async function watch(review: Report['review'], panel: string) {
    const key = keyOf(review)
    const tab = `${panel}\n${key}`
    if (watching.has(tab)) return
    watching.add(tab)
    // The tab's bound file only (tabFile): unbound or lagging, it is tried again on the next report (the report asks no rebind).
    const at = await tabFile(panel, review.tags, false).catch(() => undefined)
    const { file, ws } = at ?? {}
    const r = at && parseReview(at.text)
    if (!ws || !file || !r || !r.ok) return void watching.delete(tab)
    const focus = await resolveWorkspace(orca).catch(() => undefined)
    if (focus?.id === ws.id) noteSidebarReview(r.review.github, ws.id)
    const had = watched.get(file)
    if (had) {
      // Keep the same marks and queue when another tab reports while a check is running.
      watched.delete(file)
      had.tabs.add(tab)
      had.ws = ws
      had.title = review.title
      had.agent = r.review.handoff?.terminalId
      watched.set(file, had)
    } else {
      watched.set(file, { tabs: new Set([tab]), ws, title: review.title, agent: r.review.handoff?.terminalId, marks: marksOf(r.review), busy: Promise.resolve() })
    }
    // shortcut: keeps the 200 most recently registered reviews (Orca tells no tab closing); raise it if people juggle more.
    if (watched.size > 200) {
      const [old, w] = watched.entries().next().value!
      watched.delete(old)
      for (const x of w.tabs) watching.delete(x)
    }
  }
  /** Whether the person is on this review file now: its workspace is focused and the editor that reported last is bound to
   *  it (a visible editor reports every 30 s; a tab switched away stops). Another copy of the review is another file. Without
   *  a file, the workspace is enough. */
  const looking = async (ws: Workspace, file?: string) => {
    const focused = await resolveWorkspace(orca).catch(() => undefined)
    if (focused?.id !== ws.id) return false
    if (file === undefined) return true
    const last = [...reports.values()].sort((a, b) => b.at - a.at)[0]
    return !!last && Date.now() - last.at < LOOK_MS && provenOf(last.panel)?.file === file
  }
  /** One desktop notification. notifications.show takes only a title and body: no click action. */
  const show = (ws: Workspace, head: string, review: string) =>
    orca.host.call('notifications.show', { title: head, body: t('notify.body', { review, workspace: ws.name }) }).catch((e: Error) => orca.log(`notification not shown: ${e.message}`))
  const agentIn = (file: string, terminalId: string) => {
    const w = watched.get(file)
    if (w) w.agent = terminalId
  }
  const recheck = (file: string, w: Watched) =>
    (w.busy = w.busy.then(async () => {
      const r = parseReview(await readFile(file, 'utf8').catch(() => ''))
      if (!r.ok) return
      const now = marksOf(r.review)
      const news = newsSince(w.marks, now)
      w.marks = now
      // One per change, naming both when a fix and answers land together.
      const head = [news.fixes ? t('notify.fixed', { n: news.fixes }) : '', news.answers ? t('notify.answered', { n: news.answers }) : ''].filter(Boolean).join(' · ')
      if (head && !(await looking(w.ws, file))) await show(w.ws, head, w.title)
    }).catch((e: unknown) => orca.log(`notify ${file}: ${String(e)}`)))
  const statusSub = orca.events.on('agent.status.changed', (e) => {
    for (const [file, w] of watched) if (inWorkspace(w.ws.id, w.agent)(e)) void recheck(file, w)
    void drafts.moved(e)
  })
  life.signal.addEventListener('abort', () => statusSub.dispose(), { once: true })

  orca.panels.handle('review.refreshDiff', async ({ base, head }, { panel }) => {
    const ws = await tabWs(panel.id)
    const read = () => gitDiff(ws.path, base, head)
    // Symbolic refs can move. Only the immutable diff can be reused across frames.
    const pinned = [base, head].every((ref) => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(ref))
    const files = pinned ? (await readSnapshot(`diff:${JSON.stringify([ws.id, ws.path, base, head])}`, 300_000, read)).value : await read()
    return partsOf({ files })
  })
  orca.panels.handle('answer.part', ({ token, offset }, { panel }) => partNow(token, offset, panel.id))

  orca.panels.handle('delta.snap', async (_, { panel }) => ({ snap: await gitSnapshot((await tabWs(panel.id)).path) }))
  orca.panels.handle('delta.changes', async ({ snap, to }, { panel }) => partsOf({ files: capFiles(await gitChangedSince((await tabWs(panel.id)).path, snap, to)) }))
  orca.panels.handle('checks.pr', async ({ head, github, expected, mode }, { panel }) => {
    const ws = await tabWs(panel.id)
    const read = async (verified = false) => {
      const r = await ghPrChecks(ws.path, head, github, expected, verified)
      return { available: r.available, ...(r.reason ? { reason: r.reason } : {}), ...(r.sha ? { sha: r.sha } : {}), items: r.json ? ghChecks(r.json) : [] }
    }
    // No named PR means a branch lookup, which has to check its remote and selection each time.
    const exec = ghExec(ws.path)
    const account = (github || expected) ? await githubAccount(exec) : undefined
    if (mode !== 'peek' && !account) return read()
    const key = `checks:${JSON.stringify([ws.id, ws.path, head, github, expected, account])}`
    if (mode === 'peek') return cachedSnapshot<Awaited<ReturnType<typeof read>>>(key, true)?.value ?? { available: false, items: [] }
    const { value, stale } = await readSnapshot(key, 15_000, async () => {
      const gh = githubCom(exec)
      const viewer = async () => (await viewerNow(gh)).toLowerCase() === account
      if (!await viewer()) throw new GhError('account', '')
      const out = await read(true)
      if (!await viewer() || account !== await githubAccount(exec)) throw new GhError('account', '')
      return out
    }, mode === 'restore' ? 'restore' : 'force')
    return { ...value, ...(stale ? { stale } : {}) }
  })

  orca.panels.handle('file.read', async ({ ref, path, github, resolveSuffix }, { panel }) => {
    const readLocal = (ws: { path: string }) => gitFileAt(ws.path, ref, path, resolveSuffix)
    const result = ({ path, ...file }: CitedFile) => partsOf({ ...file, ...(resolveSuffix ? { path } : {}) })
    if (!github) {
      const ws = await tabWs(panel.id)
      const read = () => readLocal(ws)
      const pinned = typeof ref === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(ref)
      return result(pinned ? (await readSnapshot(`file:${JSON.stringify([ws.id, ws.path, ref, path, !!resolveSuffix])}`, 300_000, read)).value : await read())
    }
    if (!isRepoSlug(github.owner, github.repo) || !isTreePath(path) || typeof ref !== 'string' || !/^[0-9a-f]{40}(?:\.\.\.[0-9a-f]{40})?$/.test(ref)) {
      throw new Error(coded('gh.err.invalid', { detail: 'expected a PR repository, commit and file path' }))
    }
    const ws = await tabWs(panel.id, false).catch(() => undefined)
    const local = ws && await readLocal(ws).catch(() => undefined)
    if (local) return result(local)
    const exec = ghExec([ws?.path])
    const account = ws ? await githubAccount(exec) : undefined
    const gh = account ? githubCom(exec) : new GitHub(exec)
    const viewer = async () => (await viewerNow(gh)).toLowerCase() === account
    const read = async () => {
      if (account && !await viewer()) throw new GhError('account', '')
      const [base, head] = ref.split('...')
      const at = head ? await mergeBaseOf(gh, github, base!, head) : ref
      const file = await citedFileAt(gh, github, path, at, !!resolveSuffix)
      if (account && (!await viewer() || account !== await githubAccount(exec))) throw new GhError('account', '')
      return file
    }
    if (!account) return result(await read())
    const key = `github-file:${JSON.stringify([ws?.id, ws?.path, github, ref, path, !!resolveSuffix, account])}`
    return result((await readSnapshot(key, 300_000, read)).value)
  })

  const { ahead } = historyRequests(orca, async (panel, tell) => (await commitTabs.wsOf(panel)) ?? tabWs(panel, tell), life.signal)
  const commitTabs = commitTabRequests(orca, { tabAt: (panel) => tabAt(panel, true, reach), reach, openInEditor: ghDeps.openInEditor }, ahead)
  const { sourceOf } = symbolRequests(orca, { tabWs, workspaces: async () => {
    const listed = await orca.host.call('workspace.list')
    if (listed.truncated) throw new Error('Workspace list is incomplete')
    return listed.workspaces.filter(isLocal).map((w) => w.path)
  }, tabText: async (panel) => (await tabAt(panel, false, reachText)).text }, life.signal)
  newCodeRequests(orca, { tabWs, sourceOf, shares: records.shares }, life.signal)
  screenRequests(orca, sourceOf, life.signal, (panel) => tabWs(panel, false).then((ws) => ws.path, () => undefined))

  // The review files being handed over, one hand-off each at a time: a second press is refused. It ends as `handoff.done`,
  // since waiting for the save can outlast a request.
  const handoffs = new Set<string>()
  /** The local workspace a file belongs to: the deepest that holds it (a worktree nested in another is its own). */
  const ownerOf = async (file: string) => {
    const { workspaces } = await orca.host.call('workspace.list')
    return workspaces.filter(isLocal).filter((w) => isInside(w.path, file)).sort((a, b) => b.path.length - a.path.length)[0]
  }
  // The file each tab is bound to, by panel id (Orca keeps it while the tab stays open), with its real path. The one owner of
  // a tab's binding on this side; the editor's is bindHome (editor/main.ts). Every request that starts from a review tab
  // takes its file and workspace from here (tabFile, tabWs), never from a path the editor sent nor the focused workspace.
  //   unbound (no entry: never bound, a first bind refused) → refused (handoff.rebind), the tab asked to bind again
  //     (review.rebind);
  //   bound → served from this file only; a tab behind a write it has not shown yet is refused for now (handoff.notThisFile);
  //   lost (the file is gone, moved, or resolves elsewhere: reach) → handoff.reopen, the tab asked to bind again so it shows
  //     why; never served from elsewhere, never searched again.
  // Kept in the plugin's storage, so a restarted worker and a reloaded frame find the same file and real path. Only review.bind
  // sets an entry, for a file it reached that holds the tab's text. One read back from storage is `kept` until a bind proves it
  // with the tab's text (Orca may give a tab opened after a restart an old tab's id): until then the tab's requests are refused.
  type WorkspacePeek = { review: string; tag: string; workspace: string }
  const boundFiles = new Map<string, { file: string; real: string; kept?: true; peek?: WorkspacePeek }>()
  function peekWorkspace(review?: string, tag?: string) {
    if (!review || !tag) return
    const paths = new Set([...boundFiles.values()].flatMap(({ peek }) => peek?.review === review && peek.tag === tag ? [peek.workspace] : []))
    if (paths.size === 1) return paths.values().next().value
  }
  const boundLoaded = orca.storage.get(BOUND_KEY).then((v) => {
    for (const [panel, b] of Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, { file?: unknown; real?: unknown }>) : {}))
      if (typeof b?.file === 'string' && typeof b.real === 'string' && !boundFiles.has(panel)) boundFiles.set(panel, { file: b.file, real: b.real, kept: true })
  }, (e: unknown) => orca.log(`tab bindings not read: ${String(e)}`))
  let boundSaves: Promise<unknown> = Promise.resolve()
  /** The tab's binding, moved to the newest end (the least recently used goes first). */
  const boundOf = async (panel: string) => {
    await boundLoaded
    const b = boundFiles.get(panel)
    if (b) boundFiles.delete(panel), boundFiles.set(panel, b)
    return b
  }
  function setBound(panel: string, file: string, real: string, peek: WorkspacePeek) {
    boundFiles.delete(panel)
    boundFiles.set(panel, { file, real, peek })
    // shortcut: keeps the 500 most recently used tabs (Orca tells no tab closing); one unused that long binds again from the file it kept.
    while (boundFiles.size > 500) boundFiles.delete(boundFiles.keys().next().value!)
    boundSaves = boundSaves.then(() => orca.storage.set(BOUND_KEY, Object.fromEntries([...boundFiles].map(([k, b]) => [k, { file: b.file, real: b.real }])))).catch((e: unknown) => orca.log(`tab bindings not saved: ${String(e)}`))
  }
  /** The files of the 20 tabs used last. Orca tells neither which tabs are open nor when one closes. */
  async function tabFiles() {
    await boundLoaded
    return [...new Set([...boundFiles.values()].reverse().map((b) => b.file))].slice(0, 20)
  }
  /** Notes that the review in `text` is open in a tab, with the records it shares. */
  function noteOpen(file: string, ws: Workspace, text: string) {
    const r = parseReview(text)
    if (r.ok) void records.opened(r.review, file, [`skills:${ws.path}`, ...(r.review.github ? [startKey(r.review.github)] : [])])
  }
  /** The tab's binding, unless it is only `kept`: not proven to be this tab's. */
  const provenOf = (panel: string) => {
    const b = boundFiles.get(panel)
    return b?.kept ? undefined : b
  }
  const reopen = (file: string) => new Error(coded('handoff.reopen', { files: file }))
  /** `file` as a tab's file: a local workspace holds it, it is a regular file that can be read, and its real path is inside that workspace's real
   *  path (and the one bound, given `real`). Otherwise handoff.reopen. */
  async function reach(file: string, real?: string) {
    const ws = isAbsolute(file) && resolve(file) === file && file.endsWith(REVIEW_EXT) ? await ownerOf(file) : undefined
    const now = ws && (await realpath(file).catch(() => undefined))
    const home = ws && (await realpath(ws.path).catch(() => undefined))
    if (!ws || !now || !now.endsWith(REVIEW_EXT) || !home || !isInside(home, now) || (real !== undefined && now !== real)) throw reopen(file)
    await access(now, constants.R_OK).catch(() => Promise.reject(reopen(file)))
    if (!(await stat(now).catch(() => undefined))?.isFile()) throw reopen(file)
    return { ws, real: now }
  }
  /** `reach`, with the file's text. */
  async function reachText(file: string, real?: string) {
    const at = await reach(file, real)
    return { ...at, text: await readFile(at.real, 'utf8').catch(() => Promise.reject(reopen(file))) }
  }
  const movedReviews = new Map<string, { workspace: string; expires: number }>()
  function focusedWorkspace() {
    return resolveWorkspace(orca, undefined, true).then((ws) => ws.id, () => undefined)
  }
  async function existingPr(ref: PrRef, focused?: string) {
    const { workspaces } = await orca.host.call('workspace.list')
    const suffix = new RegExp(`-${ref.number}(?:-[0-9a-f]{7}(?:-[0-9]+)?)?$`, 'i')
    await boundLoaded
    const used = [...boundFiles.values()].map(({ file }) => file)
    const matches = await Promise.all(workspaces.filter(isLocal).map(async (ws) => {
      const dir = join(ws.path, REVIEWS)
      const home = await realpath(ws.path).catch(() => undefined)
      if (!home || await realpath(dir).catch(() => undefined) !== join(home, REVIEWS)) return []
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
      return (await Promise.all(entries.filter((entry) => entry.isFile() && entry.name.endsWith(REVIEW_EXT) &&
        suffix.test(entry.name.slice(0, -REVIEW_EXT.length))).map(async ({ name }) => {
        const file = join(dir, name)
        const real = await realpath(file).catch(() => undefined)
        if (real !== join(home, REVIEWS, name)) return undefined
        const r = parseReview(await readFile(real, 'utf8').catch(() => ''))
        if (!r.ok || !samePr(r.review.github, ref)) return undefined
        const time = await stat(real).then((s) => s.mtimeMs, () => undefined)
        return time === undefined ? undefined : { ws, used: used.lastIndexOf(file), time }
      }))).filter((match) => match !== undefined)
    }))
    return matches.flat().sort((a, b) => Number(b.ws.id === focused) - Number(a.ws.id === focused) ||
      b.used - a.used || b.time - a.time)[0]?.ws
  }
  function openedElsewhere(ws: Workspace, rel: string) {
    const file = join(ws.path, rel)
    const note = { workspace: ws.name, expires: Date.now() + 10_000 }
    movedReviews.set(file, note)
    for (const [path, previous] of movedReviews) if (previous.expires <= Date.now()) movedReviews.delete(path)
    for (const [panel, b] of boundFiles) {
      if (!b.kept && b.file === file) orca.panels.post('gh.openedElsewhere', { file, ...note }, { panel })
    }
  }
  /** The tab's bound file as it is now. `tell`: a tab with no binding, or a lost one, is asked to bind again (review.rebind),
   *  so it shows the outcome; the status report does not ask (every 30 s). `look`: reach, or reachText for its text too. */
  async function tabAt<T>(panel: string, tell: boolean, look: (file: string, real: string) => Promise<T>) {
    const bound = await boundOf(panel)
    try {
      if (!bound || bound.kept) throw new Error(coded('handoff.rebind'))
      return { file: bound.file, ...(await look(bound.file, bound.real)) }
    } catch (e) {
      if (tell && ['handoff.rebind', 'handoff.reopen'].includes(codeOf((e as Error).message) ?? '')) orca.panels.post('review.rebind', {}, { panel })
      throw e
    }
  }
  /** The verified workspace of the tab's file: where its git reads, PR reads, files and agents run. */
  async function tabWs(panel: string, tell = true) {
    return (await tabAt(panel, tell, reach)).ws
  }
  /** The tab's bound file, its workspace and the exact text checked, while the tab shows that text. */
  async function tabFile(panel: string, tags: string[] | undefined, tell = true) {
    if (!tags) throw new Error(coded('handoff.olderTab')) // a tab from a build that sends no tags: only a reload helps
    const at = await tabAt(panel, tell, reachText)
    // The tab's text is not the file's: an agent write the tab has not shown yet (or a change since). Refused, not guessed.
    const tag = textTag(at.text)
    const own = sessionWrites.get(at.file)
    if (!tags.includes(tag) && !(own?.current === tag && tags.some((t) => own.previous.includes(t)))) {
      if (tell) orca.panels.post('review.diskChanged', { tag }, { panel })
      throw new Error(coded('handoff.notThisFile', { files: at.file }))
    }
    return { file: at.file, ws: at.ws, text: at.text }
  }
  // Where the editor's file lives, found once when the tab opens: the one file in all local workspaces that holds the review,
  // with the tab's text. Every later request of the tab uses this file, so moving the focus never moves the review's git,
  // checks or files. More than one such file: never picked here, the person picks (`choose`, then `chosen`).
  /** A late bind the tab gave up on (a pick that hung) binds nothing. */
  const bindTurns = newestTurns()
  orca.panels.handle('review.bind', async (input, { panel }) => {
    const began = performance.now()
    const { title, findingIds, workspacePath, id, tags, rebound, chosen, turn } = unpack(input, panel.id, 'review.bind')
    bindTurns.take(panel.id, turn)
    // A unique review id can prove identity while the editor catches up. Writes still require tabFile's disk tag.
    const canCatchUp = panel.id.includes('/') && !!id && !!tags?.length
    const matchesId = (text: string) => {
      const r = parseReview(text)
      return r.ok && r.review.id === id
    }
    const bind = async (file: string, real: string, ws: Workspace, tag: string) => {
      if (bindTurns.late(panel.id, turn)) throw new Error(coded('handoff.rebind'))
      setBound(panel.id, file, real, { review: id ?? title, tag, workspace: ws.path })
      void adopt(file) // a skill run nobody drives any more ends here
      void watchAgain(file, panel.id).catch((e: unknown) => orca.log(`questions not watched on: ${String(e)}`))
      // Not awaited, nor is what came with the branch (review.came): the tab's other requests wait for this answer.
      if (relative(ws.path, file).startsWith(REVIEWS)) void excludeReviews(ws.path, (m) => orca.log(m))
      orca.log(`review.bind bound ${Math.round(performance.now() - began)} ms`)
      return { workspacePath: ws.path, gen: WORKER_GEN, file, ...(movedReviews.has(file) ? { openedElsewhere: movedReviews.get(file)! } : {}), ...(tags?.includes(tag) ? {} : { diskTag: tag }) }
    }
    const bindText = (file: string, at: Awaited<ReturnType<typeof reachText>>) => {
      const tag = textTag(at.text)
      const done = bind(file, at.real, at.ws, tag)
      void done.then(() => noteOpen(file, at.ws, at.text), () => {})
      return done
    }
    const bound = await boundOf(panel.id)
    if (chosen !== undefined) {
      const { ws, real, text } = await reachText(chosen)
      const r = parseReview(text)
      if (!r.ok || !holdsReview(r.review, title, findingIds, id)) throw reopen(chosen)
      // Another text is not this tab's file: refused before it binds, so the tab keeps what it had and the person can pick again.
      if (!tags?.includes(textTag(text)) && !canCatchUp) throw new Error(coded('handoff.notThisFile', { files: chosen }))
      return bindText(chosen, { real, ws, text })
    }
    // Bound before: that file and only it, whatever its review says now. Gone or moved: the person reopens it; another text:
    // the tab has not shown a write yet (the editor waits briefly and asks again). One kept by a worker before this one is
    // proved by the tab's text; with another text, or with that file gone, it is no proof (a new tab given an old id), so the
    // review is looked for. Gone, it may still have been this tab's: what is found then is the person's to confirm (`choose`).
    let lost = false
    if (bound) {
      const at = await reachText(bound.file, bound.real).catch((e: unknown) => (bound.kept ? undefined : Promise.reject(e)))
      if (at && (tags?.includes(textTag(at.text)) || (canCatchUp && !bound.kept && matchesId(at.text)))) return bindText(bound.file, at)
      if (!bound.kept) throw new Error(coded('handoff.notThisFile', { files: bound.file }))
      lost = !at
    }
    // The tab kept a file, but no binding proves it: that file, only if it is the one that holds the review.
    const kept = rebound === undefined ? undefined : await reachText(rebound)
    if (kept && !tags?.includes(textTag(kept.text)) && !(canCatchUp && matchesId(kept.text))) throw new Error(coded('handoff.notThisFile', { files: rebound! }))
    const listedAt = performance.now()
    const { workspaces } = await orca.host.call('workspace.list')
    const searchAt = performance.now()
    const roots = workspaces.filter(isLocal).map((w) => w.path)
    const hint = [...boundFiles.values()].reverse().find(({ peek, file }) => peek?.review === (id ?? title) && tags?.includes(peek.tag) && roots.some((root) => isInside(root, file)))
    const preferred = hint && await reach(hint.file, hint.real).then(() => hint.file, () => undefined)
    const found = await findReviewFile(roots, title, findingIds, id, tags, canCatchUp, preferred)
      .finally(() => orca.log(`review.bind search ${Math.round(performance.now() - searchAt)} ms (workspace list ${Math.round(searchAt - listedAt)} ms)`))
    if (Array.isArray(found) || (lost && found && !kept))
      return { choose: await Promise.all([found].flat().map(async (file) => {
        const ws = (await ownerOf(file))!
        return { file, rel: relative(ws.path, file), ws: ws.name }
      })) }
    if (kept) {
      if (!found || (await realpath(found).catch(() => '')) !== kept.real) throw reopen(rebound!)
      return bindText(rebound!, kept)
    }
    // Not found on this machine: a remote workspace (the review's own hint, only for this message) says so instead of "no file".
    if (!found) throw await resolveWorkspace(orca, workspacePath).then(() => new Error(coded('handoff.noFile')), (e: Error) => (codeOf(e.message) === 'workspace.remote' ? e : new Error(coded('handoff.noFile'))))
    const at = await reachText(found)
    const current = parseReview(at.text)
    if (!current.ok || !holdsReview(current.review, title, findingIds, id)) throw reopen(found)
    if (!tags?.includes(textTag(at.text)) && !(canCatchUp && matchesId(at.text))) throw new Error(coded('handoff.notThisFile', { files: found }))
    return bindText(found, at)
  })
  orca.panels.handle('review.came', async (_, { panel }) => {
    const { ws } = await tabAt(panel.id, false, reach)
    // A pull or a branch switch writes the files first and git's index last: asked in between, what it brings would look like the person's own.
    const lock = await git(ws.path, ['rev-parse', '--git-path', 'index.lock']).then((p) => resolve(ws.path, p.replace(/\r?\n$/, '')), () => undefined)
    for (let n = 0; lock && n < 40 && (await access(lock).then(() => true, () => false)); n++) await new Promise((ok) => setTimeout(ok, 250))
    const { file, text } = await tabAt(panel.id, false, reachText)
    const r = parseReview(text)
    const count = r.ok ? (await cameWith(ws.path, file).catch((e: Error) => void orca.log(`review.came: git does not say what came with the branch: ${e.message}`)))?.count(r.review) : undefined
    const came = count && count.decisions + count.comments ? count : undefined
    if (came) cameCounts.set(file, came)
    else cameCounts.delete(file)
    if (painted && !calls.size) void paint().catch(notPainted)
    return { ...(came ? { came } : {}) }
  })
  orca.panels.handle('review.own', async (input, { panel }) => {
    await rememberOwn(homedir(), unpack(input, panel.id, 'review.own').marks)
    return { ok: true as const }
  })
  // A tab still open says so now and then, on screen or not.
  orca.panels.handle('review.used', async (_, { panel }) => {
    const { file, ws, text } = await tabAt(panel.id, false, reachText)
    noteOpen(file, ws, text)
    return { ok: true as const }
  })
  orca.panels.handle('storage.free', async () => (await records.room(), { ok: true as const }))
  // The file's text as checked against the tab's: the editor puts its tab back to it before the hand-off writes, and the
  // write merges anything that landed since (writeSubmitted), never overwrites it.
  orca.panels.handle('review.diskText', async ({ tags }, { panel }) => partsOf({ text: (await tabFile(panel.id, tags)).text }))
  // Explicit recovery reads through the same workspace boundary as bind, without authorizing tab writes.
  orca.panels.handle('review.reload', async (input, { panel }) => {
    const { title, findingIds, id, draft } = unpack(input, panel.id, 'review.reload')
    const bound = await boundOf(panel.id)
    const known = bound && !bound.kept ? bound : undefined
    if (!known && draft === undefined) throw new Error(coded('handoff.rebind'))
    const file = known?.file ?? await findReviewFile((await orca.host.call('workspace.list')).workspaces.filter(isLocal).map((w) => w.path), title, findingIds, id, [], true)
    if (typeof file !== 'string') throw new Error(coded('handoff.noFile'))
    const { text, ws } = await reachText(file, known?.real)
    if (!parseReview(text).ok) throw new Error(coded('handoff.otherReview'))
    let backup: string | undefined
    if (draft !== undefined && draft !== text) {
      if (!parseReview(draft).ok) throw new Error(coded('handoff.otherReview'))
      backup = join(await realReviewsDir(ws.path), `review-draft-${randomUUID()}.json`)
      await writeAtomic(backup, draft)
      await excludeReviews(ws.path, (m) => orca.log(m))
    }
    return partsOf({ text, ...(backup ? { backup } : {}) })
  })
  orca.panels.handle('upload.part', (input, { panel }) => uploadPart(panel.id, input))
  orca.panels.handle('review.handoff', async (input, { panel }) => {
    const { tags, submitted, again, of, send, resend: resendUnknown } = unpack(input, panel.id, 'review.handoff')
    const { file, ws } = await tabFile(panel.id, tags)
    // Idempotent: a double click, a key repeat or a second window never sends twice. Checked and claimed in
    // one tick (no await between), then the same decisions as the recorded hand-off are refused too.
    if (handoffs.has(file)) throw new Error(coded('handoff.duplicate'))
    handoffs.add(file)
    let going = false
    try {
      const sub = submitted ? parseReview(submitted.text) : undefined
      const disk = parseReview(await readFile(file, 'utf8').catch(() => ''))
      if (sub?.ok && disk.ok && sameReview(sub.review, disk.review) && disk.review.handoff && !resend(sub.review, disk.review.handoff.key).changed) throw new Error(coded('handoff.duplicate'))
      // Written here, so the agent reads the decisions without ⌘S; always, since the editor already put its tab back.
      const written = submitted && (await writeSubmitted(file, submitted.text, submitted.base, send, ws.path))
      const to = { panel: panel.id }
      const inFocus = () => resolveWorkspace(orca).then((w) => w.id === ws.id, () => false)
      let waitingOn: string | undefined
      const say = (text: string, wait?: { terminalId: string; agent: string }) => {
        orca.panels.post('handoff.progress', { text, ...(wait ? { terminalId: wait.terminalId } : {}) }, to)
        if (wait) void callFor(ws, (waitingOn = wait.terminalId), t('agent.blocked', { agent: wait.agent }), t('agent.blockedHow'), true)
      }
      // The submitted dismissals and choices (this tab's merged submission, or what an older tab saved) go
      // to the branch's decision ledger, with the branch's commit as the decision commit, keyed as review_get_decisions keys them: by the
      // file name when the review has no id. Not as an earlier delivery still marked had them: these go out now.
      let unrecorded: { unrecorded?: true } = {}
      const record = async (handed: Review) => {
        const r = { ...handed, delivering: undefined, id: handed.id ?? basename(file).slice(0, -REVIEW_EXT.length) }
        await recordDecisions(ws.path, r).catch((e: Error) => {
          orca.log(`ledger not written: ${e.message}`)
          if (entriesOf(r, '').length) unrecorded = { unrecorded: true } // nothing to keep: nothing to tell
        })
      }
      const job = handOff(orca, ws, file, { focused: inFocus, say, record, target: (r) => target(ws, r, file, true), launching: launching(disk.ok ? disk.review.github : undefined, ws), ...(written ? { of: written } : of ? { of } : {}), ...(again ? { again } : submitted ? {} : { older: true }), ...(send ? { send } : {}), ...(resendUnknown ? { resend: true } : {}) })
      const handed = written || (disk.ok ? disk.review : undefined)
      const which = handed ? { of: nameOf(handed) } : {}
      going = true // from here its end frees the file
      void job.catch(() => null).finally(() => release(waitingOn))
      job.then(
        (result) => (agentIn(file, result.terminalId), orca.log(`handoff ${result.path} → ${result.agent} ${result.terminalId}${result.already ? ' (already)' : ''}`), orca.panels.post('handoff.done', { ...which, result, ...unrecorded }, to)),
        (e: Error) => (orca.log(`handoff failed: ${e.message}`), orca.panels.post('handoff.done', { ...which, error: e.message, ...unrecorded }, to))
      ).finally(() => handoffs.delete(file))
    } finally {
      if (!going) handoffs.delete(file)
    }
    return { file, gen: WORKER_GEN }
  })

  orca.panels.handle('review.focusTerminal', ({ terminalId }) => orca.host.call('terminal.focus', { terminalId }))

  /** Says it on the status item: the command's return text is not shown to the person. */
  const notice = async (text: string, tooltip: string, icon: 'info' | 'bot' | 'warning' | 'refresh', tone: 'neutral' | 'warning' = 'warning') => {
    // Orca refuses a longer tooltip, and the notice with it.
    await orca.host.call('statusBar.update', { id: STATUS_ITEM, text: STATUS_PREFIX + text, icon, tone, tooltip: (STATUS_PREFIX + tooltip).slice(0, 256), visible: true }).catch((e: Error) => orca.log(`status item not updated: ${e.message}`))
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
   *  path: two worktrees at the same head ask for the same review id, each in its own folder. A disk may take names that
   *  differ only in letter case as one file, so they are one here. */
  const jobs = new Map<string, Promise<void>>()
  const jobOf = (ws: Workspace, id: string) => join(ws.path, REVIEWS, `${id}${REVIEW_EXT}`.toLowerCase())
  const exists = (path: string) => stat(path).then(() => true, () => false)
  /** Gets `prompt` to the agent (deliver's rules), then opens `rel` once the agent has written it. Once per id. */
  async function agentJob(ws: Workspace, id: string, prompt: string, who: Partial<DeliverOptions>, what: string, o: { busy: () => Promise<string>; opened?: { head: string; review: string }; ended?: (error?: string) => void; launchOnly?: true }) {
    const rel = join(REVIEWS, `${id}${REVIEW_EXT}`)
    const key = jobOf(ws, id)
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
        const sent = o.launchOnly ? { ...await launch(orca, ws.id, prompt), path: 'launch' } : await deliver(orca, ws, prompt, { focused, say, ...who })
        release(waitedOn)
        term = sent.terminalId
        const agent = sent.agent
        orca.log(`${what} → ${agent} ${term} (${sent.path}), waiting for ${rel}`)
        /** Says why there is no review yet: the agent's last lines, and its terminal on the item's next click. */
        const tell = async (key: 'agent.stopped' | 'agent.exited') => {
          const tail = (await tailOf(orca, term!)) || 'none'
          await callFor(ws, term!, t(key, { agent }), t('agent.stoppedHow', { tail }), false)
          return coded('agent.gaveUp', { what: coded(key, { agent }), how: coded('agent.stoppedHow', { tail }) })
        }
        const giveUp = async (key: 'agent.exited' | 'agent.stopped') => {
          const why = await tell(key)
          told = true
          throw new Error(why)
        }
        // Its state as Orca sees it: seen once (so a missing row means it exited), working since the prompt, idle
        // since when (a queued prompt starts within seconds of the turn before it ending), and what the item says.
        let seen = sent.path === 'live'
        let worked = false
        let idleAt = 0
        let said: 'blocked' | 'stopped' | undefined
        // Not at work for this long, it has ended: a clock never ends the wait for one that works or asks the person.
        let workedAt = Date.now()
        const over = () => Date.now() - workedAt >= 30 * 60_000
        // Back to the job's progress, unless another agent still needs the person (paint shows that first).
        const unsay = () => {
          said = undefined
          release(term)
        }
        for (; !signal.aborted; await waiter.next(idleAt && !said ? 5_000 : 15_000)) {
          if (await exists(join(ws.path, rel))) {
            release(term)
            // Asked before the open, which shows the workspace and so would always count as looking.
            if (o.launchOnly) return
            const away = o.opened && !(await looking(ws))
            await openInEditor(orca, ws, rel)
            if (away && o.opened) await show(ws, o.opened.head, o.opened.review)
            return
          }
          // A failed look says nothing about the agent.
          const list = await orca.host.call('agents.list', { workspaceId: ws.id }).catch(() => undefined)
          if (!list) {
            // Its workspace was deleted: Orca refuses every look from now on.
            if (!(await exists(ws.path))) await giveUp('agent.exited')
            continue
          }
          const a = list.agents.find((x) => x.terminalId === term)
          seen ||= !!a
          if (seen && !a) await giveUp('agent.exited')
          if (a && (a.state === 'working' || ASKS.has(a.state))) workedAt = Date.now()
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
          if (a && worked && IDLE.has(a.state) && !said) {
            idleAt ||= Date.now()
            if (Date.now() - idleAt >= 10_000) (said = 'stopped'), await tell('agent.stopped')
          }
          if (over()) await giveUp('agent.stopped')
        }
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
      () => {
        // The job's own notice goes: the item is the next job's, or the open review's again.
        busies.delete(key)
        o.ended?.()
        return paint().catch(notPainted)
      },
      async (e: Error) => {
        orca.log(`${what} failed: ${e.message}`)
        o.ended?.(e.message)
        if (!told) await notice(t('statusbar.failed'), textOf(e.message), 'warning')
      }
    ).finally(() => (jobs.delete(key), busies.delete(key)))
  }

  /** By review file: what the item says of the self-review it was made from, when that came with the branch. */
  const selfNotes = new Map<string, string>()
  /** That note for a review made from the self-review in `dir`, '' when none of its files are git's. */
  const selfNote = async (ws: Workspace, dir: string, names: string[], rel: string) => {
    const at = relative(ws.path, dir)
    const came = await cameWithBranch(ws.path, at).catch((e: Error) => (orca.log(`self-review: ${e.message}`), () => undefined))
    if (!names.some((n) => came(`${at.replaceAll(sep, '/')}/${n}`))) return ''
    const note = t('statusbar.selfTracked', { target: basename(dir) })
    selfNotes.set(join(ws.path, rel), note)
    return note
  }
  type SelfMarkdown = NonNullable<Awaited<ReturnType<typeof latestSelfMarkdown>>>
  const markdownId = async (ws: Workspace, md: SelfMarkdown) => {
    const files = await Promise.all(md.files.map(async (name) => ({ name, text: await readFile(join(md.dir, name), 'utf8') })))
    return reportId(md.target, files, await gitHead(ws.path))
  }
  /** Hands a Markdown-only self-review to an agent in `ws` (once per `id`: its target, text and head) and opens the review it creates. */
  async function convert(ws: Workspace, md: SelfMarkdown, id: string): Promise<string> {
    const rel = join(REVIEWS, `${id}${REVIEW_EXT}`)
    const note = await selfNote(ws, md.dir, md.files, rel)
    const busy = () => notice(t('statusbar.converting'), [note, t('statusbar.convertingHow', { target: md.target })].filter(Boolean).join(' '), 'bot', 'neutral')
    if (jobs.has(jobOf(ws, id))) return busy()
    if (await exists(join(ws.path, rel))) {
      await openInEditor(orca, ws, rel)
      return `Opened ${rel}`
    }
    await agentJob(ws, id, CONVERT_PROMPT(relative(ws.path, md.dir), md.files, id), { anyLive: true }, `self-review ${md.target}`, { busy })
    return busy()
  }

  /** The tabs to tell when a re-review in flight ends, by the earlier round's file: that file's next press joins it meanwhile. */
  const again = new Map<string, Set<string>>()
  const reviewingNotice = () => notice(t('again.busy'), t('again.busyHow'), 'bot', 'neutral')
  /** 다시 리뷰 요청: the agent session that made `file` reviews HEAD again as a new round (once at a time). */
  async function reviewAgain(home: Workspace, file: string, text: string, panel?: string, of?: Named): Promise<string> {
    const joins = () => {
      const panels = again.get(file)
      // Another tab pressing it meanwhile is told when it ends too.
      return !!panels && (panel && panels.add(panel), true)
    }
    if (joins()) return reviewingNotice()
    const parsed = parseReview(text)
    if (!parsed.ok) throw new Error(parsed.errors[0])
    if (of && !sameReview(of, parsed.review)) throw new Error(coded('handoff.otherReview'))
    // The one condition the tab's button and the status item share, on the text checked against the tab.
    if (!roundDone(parsed.review)) throw new Error(coded('again.notDone'))
    let prev = parsed.review
    const name = basename(file).slice(0, -REVIEW_EXT.length)
    // Told to the agent by its id: one without gets it first.
    if (!prev.id) prev = await updateReview(file, (now) => (sameReview(prev, now) ? now : coded('handoff.otherReview')))
    const previous = prev.id!
    const named = await forAgent(home.path, file, prev)
    // A PR's review: by the PR's agent, in its checkout.
    const { ws, ...pr } = (await target(home, named, file)) ?? { ws: home }
    // Same base name, the new head: self-review-pr-2042-0118077b9695 → self-review-pr-2042-81dbea94f…, -2, -3 on the same head.
    // A file name (or an older id) may hold what review_create refuses in an id (ASK_ID_RE): replaced, and left out as `previous`.
    const stem = name.replace(/-r\d+$/, '').replace(/-[0-9a-f]{12}$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 60) || 'review'
    const head = (await gitHead(ws.path)).slice(0, 12)
    let id = head ? `${stem}-${head}` : `${stem}-r2`
    const out = () => join(ws.path, REVIEWS, `${id}${REVIEW_EXT}`)
    // Two files can come to one stem: an id another re-review waits for is taken too.
    for (let n = 2; id === name || id === previous || (await exists(out())) || jobs.has(jobOf(ws, id)); n++) id = `${stem}-${head || 'r'}-${n}`
    // A second press that came while this one read git: one round. No await from here until the job is set.
    if (joins()) return reviewingNotice()
    const by = named.createdBy
    const panels = new Set(panel ? [panel] : [])
    again.set(file, panels) // until its own job ends: the id is free, so no other round writes there
    void keepChosen(orca, file, out())
    await agentJob(ws, id, AGAIN_PROMPT(file, id, REVIEW_ID_RE.test(previous) ? previous : undefined, ws.path !== home.path ? home.path : undefined), { ...(prev.github ? { ...pr, ...('note' in pr ? { note: AGAIN_NOTE(ws.path, `${prev.github.owner}/${prev.github.repo}#${prev.github.number}`) } : {}) } : 'terminalId' in pr ? pr : { ...(by?.sessionId ? { sessionId: by.sessionId } : { anyLive: true }), ...(by?.agent ? { agent: by.agent } : {}) }), before: stillHolds(file, prev) }, `re-review ${previous}`, {
      busy: reviewingNotice,
      opened: { head: t('notify.again'), review: prev.title },
      // The editors that asked show "reviewing again" until told.
      ended: (error) => (again.delete(file), panels.forEach((p) => orca.panels.post('review.againEnded', error ? { error } : {}, { panel: p })))
    })
    return reviewingNotice()
  }
  orca.panels.handle('review.again', async (input, { panel }) => {
    const { tags, of } = unpack(input, panel.id, 'review.again')
    const { file, ws, text } = await tabFile(panel.id, tags)
    await reviewAgain(ws, file, text, panel.id, of)
    return { ok: true as const, gen: WORKER_GEN }
  })
  /** The file's round is over: the next click asks for a new one. */
  const doneRound = (text: string) => {
    const r = parseReview(text)
    return r.ok && roundDone(r.review)
  }

  /** The reports whose failed import a click said: the next click opens the newest review instead. */
  const refused = new Set<string>()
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
    const stale = new Map<string, string>()
    let currentTab: { file: string; ws: Workspace; text: string; panel: string } | undefined
    for (const r of fresh()) {
      // By its verified file's owner only: another workspace's tab, or one not bound (asked to bind again), is not this click's.
      const bound = provenOf(r.panel)
      const owner = bound && (await ownerOf(bound.file))
      if (!bound) orca.panels.post('review.rebind', {}, { panel: r.panel })
      if (!owner || owner.id !== ws.id) continue
      const at = await tabFile(r.panel, r.review.tags).catch((e: Error) => {
        if (!['handoff.notThisFile', 'handoff.reopen', 'handoff.rebind', 'handoff.olderTab'].includes(codeOf(e.message) ?? '')) throw e
        stale.set(bound!.file, r.panel)
      })
      if (at && r.review.tags?.includes(textTag(at.text))) currentTab ??= { ...at, panel: r.panel }
      else if (at) stale.set(at.file, r.panel)
    }
    if (currentTab && !stale.size) {
      const { file, ws: home, text, panel } = currentTab
      if (doneRound(text)) return reviewAgain(home, file, text)
      await openInEditor(orca, home, relative(home.path, file))
      orca.panels.post('review.focusNext', {}, { panel })
      return `Showing ${relative(ws.path, file)}`
    }
    // Not in another workspace nested in this one (a worktree kept in a subfolder): that one's review is its own click's.
    const { workspaces } = await orca.host.call('workspace.list')
    const { file: newest, t: newestAt } = (await newestReviewFile(ws.path, workspaces.filter(isLocal).map((w) => w.path).filter((p) => isInside(ws.path, p)))) ?? { file: undefined, t: 0 }
    if (newest && stale.size) {
      await openInEditor(orca, ws, relative(ws.path, newest))
      const panel = stale.get(newest)
      if (panel) orca.panels.post('review.reloadDisk', {}, { panel })
      return `Opened ${relative(ws.path, newest)}`
    }
    // A self-review newer than every review: a report is imported once, again when it changed; Markdown only goes to an agent.
    const report = await latestSelfReport(ws.path)
    const md = await latestSelfMarkdown(ws.path)
    const importFailed = (which: string, e: Error) => {
      refused.add(which)
      orca.log(`self-review import failed: ${e.message}`)
      const error = textOf(e.message)
      return notice(t('statusbar.importFailed'), newest ? t('statusbar.importFailedHow', { error }) : error, 'warning')
    }
    if (md && md.t > newestAt && md.t > (report?.t ?? 0)) {
      const which = `${md.dir}:${md.t}`
      const id = await markdownId(ws, md).catch((e: Error) => e)
      if (!(id instanceof Error)) return convert(ws, md, id)
      if (!refused.has(which)) return importFailed(which, id)
    }
    if (report && report.t > newestAt) {
      const which = `${report.file}:${report.t}`
      const got = await importReport(ws, report.file).catch((e: Error) => e)
      if (!(got instanceof Error)) {
        await selfNote(ws, dirname(report.file), [basename(report.file)], got.rel)
        await openInEditor(orca, ws, got.rel)
        return `${got.have ? 'Opened' : 'Imported and opened'} ${got.rel}`
      }
      if (!refused.has(which)) return importFailed(which, got)
    }
    if (newest) {
      await openInEditor(orca, ws, relative(ws.path, newest))
      // Nothing newer than a finished round: it opens, and the item offers the next round (its next click).
      if (doneRound(await readFile(newest, 'utf8').catch(() => ''))) return notice(t('again.offer'), t('again.offerHow'), 'refresh', 'neutral')
      return `Opened ${relative(ws.path, newest)}`
    }
    if (await openWelcome(ws)) return 'Opened Verdict Get Started'
    // No review of its own: the branch's GitHub PR opens as a GitHub-only review.
    const pr = await branchPrOf(ws.path).catch((e: GhError) => e)
    if (pr instanceof GhError) return `Opened ${await openPrForm(orca, ghDeps.openInEditor, ws, pr.message)}`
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

  const welcomeJobs = new Map<string, { id: string; state?: 'working' | 'ready'; error?: string }>()
  const welcomeHome = async (path: string) => {
    const ws = await resolveWorkspace(orca)
    if (ws.path !== path) throw new Error(coded('handoff.notFocused', { workspace: path }))
    return ws
  }
  orca.panels.handle('welcome.github', async ({ workspacePath }) => {
    const ws = await welcomeHome(workspacePath)
    try {
      const result = await ghExec(ws.path, 10_000)(['auth', 'status', '--hostname', 'github.com'])
      return result.missing ? { error: new GhError('noGh', 'gh').message }
        : result.code === 0 ? {} : { error: new GhError('auth', '').message }
    } catch (e) {
      return { error: (e as Error).message }
    }
  })
  orca.panels.handle('welcome.review', async ({ workspacePath, action }) => {
    const ws = await welcomeHome(workspacePath)
    const job = welcomeJobs.get(ws.id)
    if (job?.state === 'ready') {
      const rel = join(REVIEWS, job.id + REVIEW_EXT)
      if (await exists(join(ws.path, rel))) {
        if (action === 'open') await openInEditor(orca, ws, rel)
        return { state: job.state }
      }
      if (welcomeJobs.get(ws.id) === job) welcomeJobs.delete(ws.id)
    }
    if (job?.state === 'working') return { state: job.state }
    const inGit = await git(ws.path, ['rev-parse', '--is-inside-work-tree']).catch(() => '')
    if (inGit.trim() !== 'true') return { error: coded('welcome.noGit') }
    const branch = await git(ws.path, ['rev-parse', '--abbrev-ref', 'HEAD']).then((s) => s.trim(), () => undefined)
    const target = branch ?? (await git(ws.path, ['symbolic-ref', '--short', 'HEAD']).catch(() => 'HEAD')).trim()
    let base = ''
    if (branch) {
      for (const ref of ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master']) {
        base = (await git(ws.path, ['merge-base', 'HEAD', ref]).catch(() => '')).trim()
        if (base) break
      }
    }
    const [tracked, untracked] = await Promise.all([
      branch ? git(ws.path, ['diff', '--name-only', '-z', base || 'HEAD', '--', '.']) : '',
      git(ws.path, ['ls-files', '-z', ...(branch ? [] : ['--cached']), '--others', '--exclude-standard', '--', '.'])
    ])
    const count = new Set((tracked + untracked).split('\0').filter(Boolean)).size
    if (!count) return { error: coded('welcome.noChanges') }
    if (action !== 'start') return { branch: target, count, ...(job?.error ? { error: job.error } : {}) }
    const running = welcomeJobs.get(ws.id)
    if (running?.state) return { state: running.state }
    const next = { id: `first-review-${randomUUID()}`, state: 'working' as 'working' | 'ready' | undefined, error: undefined as string | undefined }
    welcomeJobs.set(ws.id, next)
    const busy = () => notice(t('welcome.working'), t('welcome.agentDesc'), 'bot', 'neutral')
    const scope = branch ? `Review changes from ${base || 'HEAD'} through the working tree, including untracked files.` : 'Review the staged and untracked files in this unborn branch.'
    await agentJob(ws, next.id, `Review the changes in this workspace. ${scope} Call the ${MCP_NAME} MCP tool review_guide first, then save the review with review_create using id "${next.id}". Provide explicit files and hunks for uncommitted changes. Do not change code, commit, push or post to GitHub.`, {}, 'first review', {
      launchOnly: true,
      busy,
      ended: (error) => {
        next.error = error
        next.state = error ? undefined : 'ready'
        orca.panels.post('welcome.done', { workspacePath })
      }
    })
    await paint().catch(notPainted)
    return { state: 'working' as const }
  })

  void eligible.then(async (open) => {
    if (!open || life.signal.aborted) return
    const ws = await resolveWorkspace(orca).catch(() => undefined)
    if (ws && !life.signal.aborted && !(await newestReviewFile(ws.path)) && (await resolveWorkspace(orca).catch(() => undefined))?.id === ws.id) await openWelcome(ws)
  }).catch((e: unknown) => orca.log(`welcome open: ${String(e)}`))

  orca.commands.register('review.getStarted', async () => {
    try {
      await openWelcome(await resolveWorkspace(orca), true)
      return 'Opened Verdict Get Started'
    } catch (e) {
      return notice(t('statusbar.failed'), textOf((e as Error).message), 'warning')
    }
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
      return `Opened ${await openPrForm(orca, ghDeps.openInEditor, ws)}`
    } catch (e) {
      orca.log(`open pull request failed: ${(e as Error).message}`)
      return notice(t('statusbar.failed'), textOf((e as Error).message), 'warning')
    }
  })

  orca.commands.register('review.finish', async () => {
    const ws = await resolveWorkspace(orca).catch(() => undefined)
    const candidates = ws ? await Promise.all(fresh().map(async ({ panel }) => {
      const at = await tabAt(panel, false, reach).catch(() => undefined)
      if (at?.ws.id === ws.id) return { panel, real: at.real }
    })) : []
    const [first, ...rest] = candidates.filter((candidate) => candidate !== undefined)
    if (!first) return notice(t('finish.noReview'), t('finish.openLatest'), 'info')
    // shortcut: reports can outlive a tab and the host exposes no active editor; ask the user when several files qualify.
    if (rest.some(({ real }) => real !== first.real)) return notice(t('finish.multipleReviews'), t('finish.useTab'), 'info')
    orca.panels.post('review.finish', {}, { panel: first.panel })
    return 'Sent the finish request to the review editor'
  })
}
