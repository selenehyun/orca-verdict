// The worker's GitHub requests (src/github.ts over the person's gh). One write per PR at a time (a double
// press is refused, not queued); every write re-reads the PR first so the head check uses GitHub's state now.
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { GhError, GitHub, branchPr, buildRemoteReview, fetchAvatar, ghExec, listThreads, listViewed, mergeBaseOf, mutate, openPrOfBranch, prMeta, repoOf, type PrRef } from './github'
import { checkoutBase, pageOf, parsePrInput, partsOf, type GhThread, type PrMeta, type ViewedState } from './gh-model'
import { isSafeRef, run } from './git'
import { excludeReviews, realReviewsDir } from './ledger-io'
import { save as saveReview, ToolError, updateReview } from '../mcp/tools'
import { parseReview, serializeReview, type Review } from './format'
import { coded } from './i18n'
import { diffKey } from './gh-model'
import { holdAutoOpen, openPrLocally, prInfo } from './pr-local'

type Workspace = { id: string; name: string; path: string }
type Deps = { resolveWorkspace: (path?: string) => Promise<Workspace>; openInEditor: (ws: Workspace, rel: string) => Promise<void> }
/** `head`: a checkout review's own head, for the local-head check (the workspace may have another branch out). */
type Entry = { ref: PrRef; cwd?: string; head?: string }
type Lists = { threads: GhThread[]; viewed: [string, ViewedState][] }

const revParse = (cwd: string, ref: string) =>
  isSafeRef(ref)
    ? new Promise<string | undefined>((resolve) => execFile('git', ['-C', cwd, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`], (e, out) => resolve(e ? undefined : String(out).trim())))
    : Promise.resolve(undefined)
/** Commits on `ref` that neither a remote-tracking branch nor the PR head has: the local work GitHub cannot show.
 *  The PR head counts too (a fork PR's checkout has no remote-tracking branch); when it is not here yet it is
 *  fetched from the base repo's pull ref. Unknown counts as none (새로고침 then rebuilds from GitHub). */
async function unpushedOf(cwd: string, ref: string, prHead: string, number: number): Promise<number> {
  if (!isSafeRef(ref)) return 0
  const run = (args: string[]) => new Promise<string | undefined>((resolve) => execFile('git', ['-C', cwd, ...args], (e, out) => resolve(e ? undefined : String(out).trim())))
  const count = () => run(['rev-list', '--count', `${ref}^{commit}`, '--not', '--remotes', prHead])
  const n = (await count()) ?? ((await run(['fetch', '--quiet', 'origin', `pull/${number}/head`])) !== undefined ? await count() : undefined)
  return Number(n) || 0
}

/** Builds the PR's review file from GitHub (no checkout) in the workspace's .orca/reviews and opens it. */
export async function openPullRequest(orca: OrcaWorkerApi, deps: Deps, ref: PrRef, workspacePath?: string): Promise<string> {
  const ws = await deps.resolveWorkspace(workspacePath)
  const review = await buildRemoteReview(new GitHub(ghExec(ws.path)), ref)
  const dir = await realReviewsDir(ws.path)
  await excludeReviews(ws.path, (m) => orca.log(m))
  // The PR's file holds the person's work on another head or diff (or does not parse): this round gets its own
  // file, the first free <id>-<head7>[-n]; no earlier file is ever rewritten.
  let rel = ''
  let wrote = false
  for (let n = 0; n < 50 && !wrote; n++) {
    const fresh = n ? { ...review, id: `${review.id!.slice(0, 69)}-${review.github!.headSha.slice(0, 7)}${n > 1 ? `-${n}` : ''}` } : review
    rel = join('.orca', 'reviews', `${fresh.id}.orcareview`)
    const file = join(dir, `${fresh.id}.orcareview`)
    // Only a missing file is free; a link or folder there is not, and any other read error stops.
    const statOf = () => lstat(file).catch((e: { code?: string }) => (e.code === 'ENOENT' ? undefined : Promise.reject(e)))
    let st = await statOf()
    // New: written only if still missing, and only if the MCP tools can read it back (8 MiB). An earlier file:
    // refreshed through updateReview, which merges an agent write landing meanwhile; a file it cannot read is taken.
    let raced = false
    if (!st) {
      const err = await saveReview(file, fresh, true).then(() => undefined, (e: unknown) => e ?? new Error('save failed'))
      if (!err) wrote = true
      // Another open of this PR made it meanwhile: that file is refreshed below like any earlier one.
      else if (!(st = await statOf())) throw err
      else raced = true
    }
    // That other open may still be writing it (an exclusive write is not atomic): a few reads before it counts as taken.
    for (let i = 0; !wrote && st?.isFile() && i < (raced ? 10 : 1); i++) {
      if (i) await new Promise((r) => setTimeout(r, 50))
      wrote = await updateReview(file, (old) => nextRound(fresh, serializeReview(old)) ?? 'taken').then(() => true, (e: unknown) => (e instanceof ToolError ? false : Promise.reject(e)))
    }
  }
  if (!wrote) throw new Error(`no free review file for ${ref.owner}/${ref.repo}#${ref.number} in .orca/reviews`)
  await deps.openInEditor(ws, rel)
  orca.log(`opened ${ref.owner}/${ref.repo}#${ref.number} as ${rel}`)
  return rel
}

/** Fields only the person, an agent or a round of work fill: a file with any of them is not replaced. */
const WRITTEN = ['handoff', 'whatItDoes', 'verdict', 'notChecked', 'agentUsage', 'checks', 'createdBy', 'scale', 'skills', 'skillRun'] as const

/** What to write when a PR's review file is opened again: on the same head and diff the earlier file refreshed in
 *  place (GitHub-derived fields new, everything the person and agents wrote kept); `fresh` when there is no
 *  earlier file or it holds nothing of the person's; undefined when it holds their work on another head or diff, or
 *  does not parse (a newer format, a hand edit), which is never rewritten (its anchors are that head's lines, its id keys its cost, seen state and ledger). */
function nextRound(fresh: Review, oldText?: string): Review | undefined {
  if (oldText === undefined || !fresh.github) return fresh
  const old = parseReview(oldText)
  if (!old.ok) return undefined
  const o = old.review
  // Another PR's file under this name (ids are cut at 80 characters): never this PR's round.
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  if (o.github && !(same(o.github.owner, fresh.github.owner) && same(o.github.repo, fresh.github.repo) && o.github.number === fresh.github.number)) return undefined
  // The very same diff, line for line: every anchor (either side) still holds. A retarget or a file the rebuild
  // could not read this time is another round; the earlier file stays as it is.
  if (o.github?.headSha === fresh.github.headSha && diffKey(o.files) === diffKey(fresh.files))
    return { ...o, title: fresh.title, summary: fresh.summary, github: fresh.github, ...(o.id ?? fresh.id ? { id: o.id ?? fresh.id } : {}) }
  const written = o.findings.length || o.notes.length || o.status !== 'open' || WRITTEN.some((k) => o[k] !== undefined)
  return written ? undefined : fresh
}

/** The open-PR input as a PR: a bare number is the PR of the repo gh resolves in the workspace. */
export async function resolvePrInput(input: string, cwd: () => Promise<string>): Promise<PrRef> {
  const got = parsePrInput(input)
  if (!got) throw new Error(coded('gh.badUrl'))
  if (got.owner) return got
  const repo = await repoOf(ghExec(await cwd())).catch(() => undefined)
  if (!repo) throw new Error(coded('gh.noRepo'))
  return { ...repo, number: got.number }
}

/** A workspace Orca just created (its worktree palette's smart create from a PR, or any other create): when
 *  its branch heads an open PR, that PR's review opens in it. In the background: editor.open alone does not
 *  switch workspaces, so whoever moved on stays where they are. No PR, a folder, the setting off: nothing.
 *  `seen` keeps one open per workspace. */
export async function openCreatedPr(
  orca: OrcaWorkerApi,
  deps: Deps,
  e: { workspaceId: string; kind: string; path: string; branch: string },
  seen: Set<string>,
  prOf = (cwd: string, branch: string) => openPrOfBranch(ghExec(cwd), branch),
  open = (ref: PrRef, path: string) => openPullRequest(orca, { ...deps, openInEditor: openQuietly(orca) }, ref, path)
): Promise<string | undefined> {
  if (e.kind !== 'worktree' || !isSafeRef(e.branch) || seen.has(e.workspaceId)) return undefined
  // A create of "로컬 워크트리로 열기" may be in flight: once it settles, its workspace is in `seen` (it opens its own).
  await Promise.allSettled(holdAutoOpen)
  if (seen.has(e.workspaceId)) return undefined
  if ((await orca.settings.get('autoOpenPr').catch(() => true)) === false) return undefined
  seen.add(e.workspaceId)
  const ref = await prOf(e.path, e.branch)
  return ref ? open(ref, e.path) : undefined
}
/** Workspaces whose review was opened already (by the auto-open hook or "로컬 워크트리로 열기"). */
export const autoOpened = new Set<string>()
/** Opens the file in that workspace's editor without showing the workspace. */
export const openQuietly = (orca: OrcaWorkerApi) => async (ws: Workspace, rel: string) => void (await orca.host.call('editor.open', { workspaceId: ws.id, path: rel }))

/** The focused workspace's branch PR, if it has one (for "open latest review" with no review of its own). */
export async function branchPrOf(cwd: string): Promise<PrRef | undefined> {
  return branchPr(ghExec(cwd)).catch(() => undefined)
}

// One answer with the PR (its body up to ~200 kB of UTF-8) under Orca's 1 MiB: an item too big for its share waits for gh.page.
const firstPages = (e: Lists) => ({ threads: pageOf(e.threads, 0, 450_000, false), viewed: pageOf(e.viewed, 0, 150_000, false) })
/** The merge base now, when the base tip moved since the review's build (`since`); else nothing to read. */
const movedBase = async (gh: GitHub, ref: PrRef, pr: PrMeta, since?: { baseSha: string; mergeBase?: string }): Promise<PrMeta> =>
  // Unreadable: the load goes on without it (a line write reads it again and refuses then).
  since?.mergeBase && pr.baseSha !== since.baseSha ? { ...pr, ...(await mergeBaseOf(gh, ref, pr.baseSha, pr.headSha).then((mergeBase) => ({ mergeBase }), () => ({}))) } : pr

export function githubRequests(orca: OrcaWorkerApi, deps: Deps) {
  const cache = new Map<string, Entry>()
  // Each load's lists, for its own pages; a tab pages right after its load, so the 20 newest are plenty.
  const snaps = new Map<string, Lists>()
  let snapNo = 0
  const snapOf = (lists: Lists) => {
    const snap = `s${++snapNo}`
    snaps.set(snap, lists)
    if (snaps.size > 20) snaps.delete(snaps.keys().next().value!)
    return snap
  }
  const writing = new Set<string>()
  const entry = (key: string) => {
    const e = cache.get(key)
    if (!e) throw new Error(coded('gh.err.notFound', { detail: 'refresh the PR first' }))
    return e
  }
  const toError = (e: unknown) => (e instanceof GhError ? new Error(e.message) : e)

  orca.panels.handle('gh.load', async ({ github, workspacePath, repo }) => {
    const t0 = Date.now()
    try {
      let ref: PrRef | undefined = github ? { owner: github.owner, repo: github.repo, number: github.number } : undefined
      let cwd: string | undefined
      if (!ref) {
        const at = (cwd = (await deps.resolveWorkspace(workspacePath)).path)
        // The review's branch PR, not whatever is checked out now. The checked-out branch goes without a name (gh
        // reads its config); another one by the PR its config pulls (a fork PR's pr-N branch), else by name.
        const [mine, now] = await Promise.all([repo?.head, 'HEAD'].map(async (r) => (r && isSafeRef(r) ? (await run(at, ['rev-parse', '--symbolic-full-name', r]).catch(() => '')).trim().replace(/^refs\/remotes\/[^/]+\//, 'refs/heads/') : '')))
        // A head that names no branch (a SHA, a tag) has no PR to find: never the checked-out branch's.
        if (repo?.head && !mine.startsWith('refs/heads/')) throw new GhError('noPr', '')
        const branch = mine.startsWith('refs/heads/') && mine !== now ? mine.slice('refs/heads/'.length) : undefined
        // shortcut: a branch named like another fork's PR head may find that PR; its head then differs, so writes stay refused (localAhead).
        // A branch tracking another name (pr-N on a same-repo PR, a rename) goes by the name it tracks.
        const [, pull, tracked] = (branch && /^refs\/(?:pull\/(\d+)\/head|heads\/(.+))$/.exec((await run(at, ['config', `branch.${branch}.merge`]).catch(() => '')).trim())) || []
        ref = await branchPr(ghExec(cwd), pull ? Number(pull) : tracked || branch)
        if (!ref) throw new GhError('noPr', '')
      }
      const gh = new GitHub(ghExec(cwd))
      const [meta, threads, viewed] = await Promise.all([prMeta(gh, ref, { body: true }), listThreads(gh, ref), listViewed(gh, ref)])
      const pr = await movedBase(gh, ref, meta, github ?? checkoutBase(repo))
      // Per checkout and pinned head too: a URL review of the same PR must not drop this one's cwd, nor another
      // round of it swap in its head (writes check the local head against it).
      const head = repo ? repo.headSha ?? repo.head : undefined
      const key = `${pr.viewer}@${ref.owner}/${ref.repo}#${ref.number}${cwd ? `@${cwd}` : ''}${head ? `@${head}` : ''}`
      cache.set(key, { ref, cwd, ...(head ? { head } : {}) })
      if (cache.size > 200) cache.delete(cache.keys().next().value!)
      const lists = { threads, viewed: Object.entries(viewed) }
      const localHead = cwd && repo ? await revParse(cwd, repo.headSha ?? repo.head) : undefined
      const workspaceHead = cwd ? await revParse(cwd, 'HEAD') : undefined
      // Counted on the branch, not the pinned head: after a force-push the pinned commits are on no remote, yet nothing is unpushed.
      const unpushed = localHead && localHead !== pr.headSha ? await unpushedOf(cwd!, repo!.head, pr.headSha, ref.number) : 0
      orca.log(`gh.load ${key}: ${threads.length} threads, ${Object.keys(viewed).length} files in ${Date.now() - t0} ms`)
      return { key, snap: snapOf(lists), pr, threads: threads.length, files: Object.keys(viewed).length, first: firstPages(lists), ...(localHead ? { localHead } : {}), ...(workspaceHead ? { workspaceHead } : {}), ...(unpushed ? { unpushed } : {}) }
    } catch (e) {
      orca.log(`gh.load failed in ${Date.now() - t0} ms: ${(e as Error).message}`)
      throw toError(e)
    }
  })

  orca.panels.handle('gh.page', ({ snap, kind, offset }) => {
    const e = snaps.get(snap)
    if (!e) throw new Error(coded('gh.err.notFound', { detail: 'refresh the PR first' }))
    return pageOf<unknown>(kind === 'threads' ? e.threads : e.viewed, offset)
  })

  orca.panels.handle('gh.mutate', async ({ key, expectedHead, expectedBaseRef, expectedBase, mutation }) => {
    const e = entry(key)
    // One write per PR, whichever tab sends it.
    const lock = `${e.ref.owner}/${e.ref.repo}#${e.ref.number}`.toLowerCase()
    if (writing.has(lock)) throw new Error(coded('gh.err.busy'))
    writing.add(lock)
    try {
      const gh = new GitHub(ghExec(e.cwd))
      const pr = await prMeta(gh, e.ref)
      const localHead = e.cwd ? await revParse(e.cwd, e.head ?? 'HEAD') : undefined
      return await mutate(gh, e.ref, { pr, expectedHead, ...(expectedBaseRef ? { expectedBaseRef } : {}), ...(expectedBase ? { expectedBase } : {}), ...(localHead ? { localHead } : {}) }, mutation)
    } catch (err) {
      throw toError(err)
    } finally {
      writing.delete(lock)
    }
  })

  orca.panels.handle('gh.openPr', async ({ url, workspacePath }) => {
    const ref = await resolvePrInput(url, async () => (await deps.resolveWorkspace(workspacePath)).path)
    try {
      return { file: await openPullRequest(orca, deps, ref, workspacePath) }
    } catch (e) {
      throw toError(e)
    }
  })

  // 새로고침: the PR's review built from GitHub at its current head, for the editor to carry its state into.
  orca.panels.handle('gh.fresh', async ({ github }) => {
    try {
      return partsOf({ review: await buildRemoteReview(new GitHub(ghExec()), { owner: github.owner, repo: github.repo, number: github.number }) })
    } catch (e) {
      throw toError(e)
    }
  })

  // The open dialog: what the input is (title, branch, matching projects), then the local worktree.
  orca.panels.handle('gh.prInfo', async ({ url, workspacePath }) => {
    const ref = await resolvePrInput(url, async () => (await deps.resolveWorkspace(workspacePath)).path)
    const info = await prInfo(orca, ref).catch((e) => {
      throw toError(e)
    })
    return { github: ref, ...info, projects: info.projects.map(({ id, name }) => ({ id, name })) }
  })
  orca.panels.handle('gh.openLocal', async ({ github, projectId }, { panel }) => {
    const ref = { owner: github.owner, repo: github.repo, number: github.number }
    const to = { panel: panel.id }
    try {
      return await openPrLocally(orca, ref, projectId, (step) => orca.panels.post('gh.localStep', { step }, to), (path) => openPullRequest(orca, deps, ref, path), autoOpened)
    } catch (e) {
      throw toError(e)
    }
  })

  // Avatars per URL, the 300 newest: one fetch each, failures too (the editor shows the initial).
  const avatars = new Map<string, Promise<string | undefined>>()
  orca.panels.handle('gh.avatar', async ({ url }) => {
    if (!avatars.has(url)) avatars.set(url, fetchAvatar(url))
    if (avatars.size > 300) avatars.delete(avatars.keys().next().value!)
    const data = await avatars.get(url)
    return data ? { data } : {}
  })

  // Re-reads only the threads and Viewed states (after a write), keeping the key.
  orca.panels.handle('gh.reload', async ({ key, since }) => {
    const e = entry(key)
    try {
      const gh = new GitHub(ghExec(e.cwd))
      // With the description in the same query: a new head may come with a new one, and one query beats a second round trip.
      const [meta, threads, viewed] = await Promise.all([prMeta(gh, e.ref, { body: true }), listThreads(gh, e.ref), listViewed(gh, e.ref)])
      const pr = await movedBase(gh, e.ref, meta, since)
      const lists = { threads, viewed: Object.entries(viewed) }
      return { key, snap: snapOf(lists), pr, threads: threads.length, files: Object.keys(viewed).length, first: firstPages(lists) }
    } catch (err) {
      throw toError(err)
    }
  })
}
