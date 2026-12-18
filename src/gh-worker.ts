// The worker's GitHub requests (src/github.ts over the person's gh). One write per PR at a time (a double
// press is refused, not queued); every write re-reads the PR first so the head check uses GitHub's state now.
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { GhError, GitHub, branchPr, buildRemoteReview, fetchAvatar, ghExec, listThreads, listViewed, mutate, openPrOfBranch, prMeta, repoOf, type PrRef } from './github'
import { pageOf, parsePrInput, type GhThread, type ViewedState } from './gh-model'
import { isSafeRef } from './git'
import { parseReview, serializeReview, type Review } from './format'
import { coded } from './i18n'
import { holdAutoOpen, openPrLocally, prInfo } from './pr-local'

type Workspace = { id: string; name: string; path: string }
type Deps = { resolveWorkspace: (path?: string) => Promise<Workspace>; openInEditor: (ws: Workspace, rel: string) => Promise<void> }
type Entry = { ref: PrRef; cwd?: string; threads: GhThread[]; viewed: [string, ViewedState][] }

const revParse = (cwd: string, ref: string) =>
  isSafeRef(ref)
    ? new Promise<string | undefined>((resolve) => execFile('git', ['-C', cwd, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`], (e, out) => resolve(e ? undefined : String(out).trim())))
    : Promise.resolve(undefined)

const mergeBase = (cwd: string, a: string, b: string) =>
  isSafeRef(a) && isSafeRef(b)
    ? new Promise<string | undefined>((resolve) => execFile('git', ['-C', cwd, 'merge-base', a, b], (e, out) => resolve(e ? undefined : String(out).trim())))
    : Promise.resolve(undefined)

/** Builds the PR's review file from GitHub (no checkout) in the workspace's .orca/reviews and opens it. */
export async function openPullRequest(orca: OrcaWorkerApi, deps: Deps, ref: PrRef, workspacePath?: string): Promise<string> {
  const ws = await deps.resolveWorkspace(workspacePath)
  const review = await buildRemoteReview(new GitHub(ghExec(ws.path)), ref)
  const rel = join('.orca', 'reviews', `${review.id}.orcareview`)
  await mkdir(join(ws.path, '.orca', 'reviews'), { recursive: true })
  const old = await readFile(join(ws.path, rel), 'utf8').catch(() => undefined)
  await writeFile(join(ws.path, rel), serializeReview(keepPersonState(review, old)))
  await deps.openInEditor(ws, rel)
  orca.log(`opened ${ref.owner}/${ref.repo}#${ref.number} as ${rel}`)
  return rel
}

/** Opening a PR again (or rebuilding it after a push) refreshes files and GitHub fields, but keeps what the
 *  person wrote in the earlier file: its findings, notes and status. */
export function keepPersonState(fresh: Review, oldText?: string): Review {
  const old = oldText === undefined ? undefined : parseReview(oldText)
  return old?.ok ? { ...fresh, findings: old.review.findings, notes: old.review.notes, status: old.review.status } : fresh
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
  if (e.kind !== 'worktree' || !isSafeRef(e.branch) || seen.has(e.workspaceId) || holdAutoOpen.n > 0) return undefined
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

const firstPages = (e: Entry) => ({ threads: pageOf(e.threads, 0), viewed: pageOf(e.viewed, 0) })

export function githubRequests(orca: OrcaWorkerApi, deps: Deps) {
  const cache = new Map<string, Entry>()
  const writing = new Set<string>()
  const entry = (key: string) => {
    const e = cache.get(key)
    if (!e) throw new Error(coded('gh.err.notFound', { detail: 'refresh the PR first' }))
    return e
  }
  const toError = (e: unknown) => (e instanceof GhError ? new Error(e.message) : e)

  orca.panels.handle('gh.load', async ({ github, workspacePath, repoHead, repoBase }) => {
    const t0 = Date.now()
    try {
      let ref: PrRef | undefined = github ? { owner: github.owner, repo: github.repo, number: github.number } : undefined
      let cwd: string | undefined
      if (!ref) {
        cwd = (await deps.resolveWorkspace(workspacePath)).path
        ref = await branchPr(ghExec(cwd))
        if (!ref) throw new GhError('noPr', '')
      }
      const gh = new GitHub(ghExec(cwd))
      const [pr, threads, viewed] = await Promise.all([prMeta(gh, ref), listThreads(gh, ref), listViewed(gh, ref)])
      const key = `${pr.viewer}@${ref.owner}/${ref.repo}#${ref.number}`
      const entry = { ref, cwd, threads, viewed: Object.entries(viewed) }
      cache.set(key, entry)
      const localHead = cwd && repoHead ? await revParse(cwd, repoHead) : undefined
      const workspaceHead = cwd ? await revParse(cwd, 'HEAD') : undefined
      // The review diffs base..head (src/git.ts); GitHub diffs from the merge base. Unknown (not fetched) is not a mismatch.
      const [localBase, prBase] = cwd && repoBase ? await Promise.all([revParse(cwd, repoBase), mergeBase(cwd, pr.baseSha, pr.headSha)]) : []
      const baseDiffers = !!localBase && !!prBase && localBase !== prBase
      orca.log(`gh.load ${key}: ${threads.length} threads, ${Object.keys(viewed).length} files in ${Date.now() - t0} ms`)
      return { key, pr, threads: threads.length, files: Object.keys(viewed).length, first: firstPages(entry), ...(localHead ? { localHead } : {}), ...(workspaceHead ? { workspaceHead } : {}), ...(baseDiffers ? { baseDiffers } : {}) }
    } catch (e) {
      orca.log(`gh.load failed in ${Date.now() - t0} ms: ${(e as Error).message}`)
      throw toError(e)
    }
  })

  orca.panels.handle('gh.page', ({ key, kind, offset }) => {
    const e = entry(key)
    return pageOf<unknown>(kind === 'threads' ? e.threads : e.viewed, offset)
  })

  orca.panels.handle('gh.mutate', async ({ key, expectedHead, mutation }) => {
    const e = entry(key)
    if (writing.has(key)) throw new Error(coded('gh.err.busy'))
    writing.add(key)
    try {
      const gh = new GitHub(ghExec(e.cwd))
      const pr = await prMeta(gh, e.ref)
      const localHead = e.cwd ? await revParse(e.cwd, 'HEAD') : undefined
      return await mutate(gh, e.ref, { pr, expectedHead, ...(localHead ? { localHead } : {}) }, mutation)
    } catch (err) {
      throw toError(err)
    } finally {
      writing.delete(key)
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

  // Avatars per URL for this worker's life: one fetch each, failures too (the editor shows the initial).
  const avatars = new Map<string, Promise<string | undefined>>()
  orca.panels.handle('gh.avatar', async ({ url }) => {
    if (!avatars.has(url)) avatars.set(url, fetchAvatar(url))
    const data = await avatars.get(url)
    return data ? { data } : {}
  })

  // Re-reads only the threads and Viewed states (after a write), keeping the key.
  orca.panels.handle('gh.reload', async ({ key }) => {
    const e = entry(key)
    try {
      const gh = new GitHub(ghExec(e.cwd))
      const [pr, threads, viewed] = await Promise.all([prMeta(gh, e.ref), listThreads(gh, e.ref), listViewed(gh, e.ref)])
      const next = { ...e, threads, viewed: Object.entries(viewed) }
      cache.set(key, next)
      return { key, pr, threads: threads.length, files: Object.keys(viewed).length, first: firstPages(next) }
    } catch (err) {
      throw toError(err)
    }
  })
}
