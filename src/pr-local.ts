// "로컬 워크트리로 열기": a PR as a local worktree on the PR's own branch, with its review open there.
// The Orca project whose remote is the PR's repo; its workspace already on the PR branch, else a new one
// through Orca's own create (hooks, setup), started at the fetched PR head. Orca's create always makes a
// branch of its own, so gh pr checkout then puts the worktree on the PR branch (tracking the PR, forks
// included) and the branch Orca made, now unused, is deleted.
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { repoOfRemote } from './agent-session'
import { GhError, ghExec, type PrRef } from './github'
import { parsePrUrl } from './gh-model'
import { coded } from './i18n'

export type Run = (bin: 'git' | 'gh', args: string[], cwd: string) => Promise<string>
export const run: Run = async (bin, args, cwd) => {
  if (bin === 'gh') {
    const r = await ghExec(cwd)(args)
    if (r.missing) throw new GhError('noGh', 'gh')
    if (r.code !== 0) throw new Error(r.stderr.trim() || `gh ${args.slice(0, 2).join(' ')} failed`)
    return r.stdout
  }
  return new Promise((ok, no) => execFile('git', args, { cwd }, (e, out, err) => (e ? no(new Error(String(err).trim() || e.message)) : ok(String(out)))))
}

type Project = { id: string; name: string; path: string; remote: string }
export type PrInfo = {
  title: string
  headRef: string
  /** From a fork; `canPush`: pushes reach the PR (same repo, or the author lets maintainers push). */
  cross: boolean
  canPush: boolean
  projects: Project[]
  existing?: { id: string; name: string; path: string }
  /** A workspace of these projects holds a branch of the PR's head name that is not this PR's (a fork's `main`, say). */
  taken?: boolean
}

/** Orca projects on this machine with a remote on `repo` (owner/repo), with that remote's name. */
export async function projectsFor(orca: OrcaWorkerApi, repo: string, exec: Run): Promise<Project[]> {
  const { projects } = await orca.host.call('project.list')
  const out: Project[] = []
  for (const p of projects.filter((x) => x.kind === 'git' && (x.hostId === 'local' || x.hostId === null))) {
    const lines = await exec('git', ['remote', '-v'], p.path).catch(() => '')
    const remote = lines.split('\n').map((l) => l.split(/\s+/)).find(([, url]) => url && repoOfRemote(url) === repo.toLowerCase())?.[0]
    if (remote) out.push({ id: p.id, name: p.name, path: p.path, remote })
  }
  return out
}

export async function prInfo(orca: OrcaWorkerApi, ref: PrRef, exec: Run = run): Promise<PrInfo> {
  const repo = `${ref.owner}/${ref.repo}`
  // Goes into git and gh arguments below: only a well-formed owner/repo#n.
  if (!parsePrUrl(`${repo}#${ref.number}`)) throw new Error(coded('gh.badUrl'))
  const meta = JSON.parse(await exec('gh', ['pr', 'view', String(ref.number), '--repo', repo, '--json', 'title,headRefName,isCrossRepository,maintainerCanModify'], process.cwd())) as { title: string; headRefName: string; isCrossRepository: boolean; maintainerCanModify: boolean }
  const projects = await projectsFor(orca, repo, exec)
  const { workspaces } = await orca.host.call('workspace.list')
  const branchOf = (w: (typeof workspaces)[number]) => (projects.some((p) => p.id === w.projectId) ? w.branch?.replace(/^refs\/heads\//, '') : undefined)
  const named = workspaces.filter((w) => branchOf(w) === meta.headRefName)
  // The same branch name is not the same PR (forks): only a worktree whose branch gh resolves to this PR is reused,
  // the pr-<n> one made below included.
  const prOf = (path: string) => exec('gh', ['pr', 'view', '--json', 'url'], path).then((out) => parsePrUrl((JSON.parse(out) as { url: string }).url), () => undefined)
  let existing: (typeof workspaces)[number] | undefined
  for (const w of [...named, ...workspaces.filter((x) => branchOf(x) === `pr-${ref.number}`)]) {
    const at = await prOf(w.path)
    if (at && at.owner.toLowerCase() === ref.owner.toLowerCase() && at.repo.toLowerCase() === ref.repo.toLowerCase() && at.number === ref.number) {
      existing = w
      break
    }
  }
  return {
    title: meta.title,
    headRef: meta.headRefName,
    cross: meta.isCrossRepository,
    canPush: !meta.isCrossRepository || meta.maintainerCanModify,
    projects,
    ...(existing ? { existing: { id: existing.id, name: existing.name, path: existing.path } } : {}),
    ...(named.length && !existing ? { taken: true } : {})
  }
}

export type Step = 'fetch' | 'create' | 'checkout' | 'open'
/** Creates of ours in flight: the workspace.create.after auto-open waits for them, then skips the workspace
 *  each one made (it is in `seen` by then; we open it ourselves). Other workspaces still auto-open. */
export const holdAutoOpen = new Set<Promise<unknown>>()

export async function openPrLocally(
  orca: OrcaWorkerApi,
  ref: PrRef,
  projectId: string | undefined,
  step: (s: Step) => void,
  open: (path: string) => Promise<string>,
  seen: Set<string>,
  exec: Run = run
): Promise<{ file: string; workspaceId: string; created: boolean }> {
  const info = await prInfo(orca, ref, exec)
  if (info.existing) {
    step('open')
    return { file: await open(info.existing.path), workspaceId: info.existing.id, created: false }
  }
  const p = projectId ? info.projects.find((x) => x.id === projectId) : info.projects.length === 1 ? info.projects[0] : undefined
  if (!p) throw new Error(coded(info.projects.length ? 'gh.local.pick' : 'gh.local.noProject', { repo: `${ref.owner}/${ref.repo}` }))
  step('fetch')
  const into = info.cross ? `refs/remotes/${p.remote}/pr/${ref.number}` : `refs/remotes/${p.remote}/${info.headRef}`
  await exec('git', ['fetch', '--no-tags', p.remote, `+${info.cross ? `refs/pull/${ref.number}/head` : `refs/heads/${info.headRef}`}:${into}`], p.path)
  const head = (await exec('git', ['rev-parse', '--verify', `${into}^{commit}`], p.path)).trim()
  step('create')
  // At the PR head, so setup runs on the PR's code.
  const create = orca.host.call('workspace.create', { projectId: p.id, name: info.headRef, baseBranch: head, open: true }).then(({ workspaceId }) => (seen.add(workspaceId), workspaceId))
  holdAutoOpen.add(create)
  const workspaceId = await create.finally(() => holdAutoOpen.delete(create))
  const ws = (await orca.host.call('workspace.list')).workspaces.find((w) => w.id === workspaceId)
  if (!ws) throw new Error(coded('gh.local.lost'))
  step('checkout')
  const made = ws.branch?.replace(/^refs\/heads\//, '')
  // git refuses a branch another worktree has checked out, and gh pr checkout takes over a local branch of that
  // name (fast-forwards it, points its upstream at the PR): unless Orca just made it or it tracks this PR, ours gets its own.
  // shortcut: a fork PR checked out earlier with push access (upstream on the fork's URL) is not recognised and gets pr-N; safe, only a second branch.
  const cfg = (k: string) => exec('git', ['config', `branch.${info.headRef}.${k}`], ws.path).then((s) => s.trim(), () => '')
  const tracks = made === info.headRef || await exec('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${info.headRef}`], ws.path).then(
    async () => (info.cross ? (await cfg('merge')) === `refs/pull/${ref.number}/head` : (await cfg('remote')) === p.remote && (await cfg('merge')) === `refs/heads/${info.headRef}`),
    () => true
  )
  const local = info.taken || !tracks ? `pr-${ref.number}` : info.headRef
  await exec('gh', ['pr', 'checkout', String(ref.number), '--repo', `${ref.owner}/${ref.repo}`, ...(local !== info.headRef ? ['--branch', local] : [])], ws.path)
  if (!info.cross) await exec('git', ['branch', `--set-upstream-to=${p.remote}/${info.headRef}`], ws.path)
  // -d refuses a branch that holds anything not on the PR branch, so nothing is lost.
  if (made && made !== local) await exec('git', ['branch', '-d', made], ws.path).catch(() => '')
  step('open')
  return { file: await open(ws.path), workspaceId, created: true }
}
