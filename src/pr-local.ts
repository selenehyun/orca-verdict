// "로컬 워크트리로 열기": a PR as a local worktree on the PR's own branch, with its review open there.
// The Orca project whose remote is the PR's repo; its workspace already on the PR branch, else a new one
// through Orca's own create (hooks, setup), started at the fetched PR head. Orca's create always makes a
// branch of its own, so gh pr checkout then puts the worktree on the PR branch (tracking the PR, forks
// included) and the branch Orca made, now unused, is deleted.
import type { OrcaWorkerApi } from 'orca/worker'
import { fetchRemotes } from './agent-session'
import { execProgram, lineOf } from './git'
import { GhError, ghExec, prOfHead, type PrRef } from './github'
import { isPrBranch, parsePrUrl, repoOfRemote, samePr } from './gh-model'
import { coded } from './i18n'

export type Run = (bin: 'git' | 'gh', args: string[], cwd: string) => Promise<string>
export const run: Run = async (bin, args, cwd) => {
  if (bin === 'gh') {
    const r = await ghExec(cwd)(args)
    if (r.missing) throw new GhError('noGh', 'gh')
    if (r.code !== 0) throw new Error(r.stderr.trim() || `gh ${args.slice(0, 2).join(' ')} failed`)
    return r.stdout
  }
  return new Promise((ok, no) => execProgram('git', args, { cwd }, (e, out, err) => (e ? no(new Error(String(err).trim() || e.message)) : ok(String(out)))))
}

type Project = { id: string; name: string; path: string; remote: string }
export type PrInfo = {
  title: string
  headRef: string
  /** From a fork; `canPush`: pushes reach the PR (same repo, or the author lets maintainers push). */
  cross: boolean
  /** Merged or closed: its branch may be gone, or another one made under its name. */
  closed: boolean
  canPush: boolean
  projects: Project[]
  existing?: { id: string; name: string; path: string }
}

/** Orca projects on this machine with a remote that fetches from `repo` (owner/repo), with that remote's name. A push
 *  URL does not count: the PR is fetched through that remote. */
export async function projectsFor(orca: OrcaWorkerApi, repo: string, exec: Run): Promise<Project[]> {
  const { projects } = await orca.host.call('project.list')
  const out: Project[] = []
  for (const p of projects.filter((x) => x.kind === 'git' && (x.hostId === 'local' || x.hostId === null))) {
    const lines = await exec('git', ['remote', '-v'], p.path).catch(() => '')
    const remote = fetchRemotes(lines).find(([, url]) => repoOfRemote(url!) === repo.toLowerCase())?.[0]
    if (remote) out.push({ id: p.id, name: p.name, path: p.path, remote })
  }
  return out
}

export async function prInfo(orca: OrcaWorkerApi, ref: PrRef, exec: Run = run): Promise<PrInfo> {
  const repo = `${ref.owner}/${ref.repo}`
  // Goes into git and gh arguments below: only a well-formed owner/repo#n.
  if (!parsePrUrl(`${repo}#${ref.number}`)) throw new Error(coded('gh.badUrl'))
  const meta = JSON.parse(await exec('gh', ['pr', 'view', String(ref.number), '--repo', repo, '--json', 'title,headRefName,isCrossRepository,maintainerCanModify,state'], process.cwd())) as { title: string; headRefName: string; isCrossRepository: boolean; maintainerCanModify: boolean; state: string }
  const projects = await projectsFor(orca, repo, exec)
  const { workspaces } = await orca.host.call('workspace.list')
  const branchOf = (w: (typeof workspaces)[number]) => (projects.some((p) => p.id === w.projectId) ? w.branch?.replace(/^refs\/heads\//, '') : undefined)
  const named = workspaces.filter((w) => branchOf(w) === meta.headRefName)
  // The same branch name is not the same PR (forks): only a worktree whose branch gh resolves to this PR is reused,
  // the pr-<n> one made below included.
  const prOf = (path: string) =>
    prOfHead(path, undefined, { about: ref, git: (args) => exec('git', args, path), gh: (args) => exec('gh', args, path).then((stdout) => ({ code: 0, stdout, stderr: '' }), (e: Error) => ({ code: 1, stdout: '', stderr: e.message })) }).catch(() => undefined)
  let existing: (typeof workspaces)[number] | undefined
  for (const w of [...named, ...workspaces.filter((x) => isPrBranch(branchOf(x), ref.number))]) {
    if (samePr(await prOf(w.path), ref)) {
      existing = w
      break
    }
  }
  return {
    title: meta.title,
    headRef: meta.headRefName,
    cross: meta.isCrossRepository,
    closed: meta.state !== 'OPEN',
    canPush: !meta.isCrossRepository || meta.maintainerCanModify,
    projects,
    ...(existing ? { existing: { id: existing.id, name: existing.name, path: existing.path } } : {})
  }
}

/** Where a PR's head is kept in a clone: a place of Verdict's own, which no fetch of branches writes or prunes, so the remote's
 *  own branch `pr/<n>` stays what it is (refs/remotes/<remote>/pr/<n> held it before). */
export const pullSpec = (remote: string, number: number) => `+refs/pull/${number}/head:refs/verdict/pull/${remote}/${number}/head`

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
  const tracking = `refs/remotes/${p.remote}/${info.headRef}`
  const fetch = (spec: string) => exec('git', ['fetch', '--no-tags', p.remote, spec], p.path).then(() => spec.slice(spec.indexOf(':') + 1))
  // A merged or closed PR's branch may be deleted, or another one made under its name: its head is refs/pull/<n>/head,
  // and its worktree is a branch of ours that tracks that ref (prOfHead finds the PR by it, so it is reused next time).
  const pulled = info.cross || info.closed
  // A PR head an earlier version kept at refs/remotes/<remote>/pr/<n> blocks a branch named `pr` or `pr/<n>/…`. Such a branch
  // is on this very remote now, which cannot hold both names: what is in the way is stale.
  if (!pulled && /^pr(\/|$)/.test(info.headRef))
    for (const r of (await exec('git', ['for-each-ref', '--format=%(refname)', `refs/remotes/${p.remote}/pr`], p.path)).split('\n'))
      if (r && (r.startsWith(`${tracking}/`) || tracking.startsWith(`${r}/`))) await exec('git', ['update-ref', '-d', r], p.path)
  const into = pulled ? await fetch(pullSpec(p.remote, ref.number)) : await fetch(`+refs/heads/${info.headRef}:${tracking}`)
  const head = (await exec('git', ['rev-parse', '--verify', `${into}^{commit}`], p.path)).trim()
  // The PR's branch here, chosen before anything is made. git refuses a branch another worktree has checked out, and gh pr
  // checkout takes over a local branch of that name (fast-forwards it, points its upstream at the PR): only a name nobody
  // has, or one that tracks this PR and is checked out nowhere; pr-<n>, pr-<n>-2, … when the head's own is neither.
  // shortcut: a fork PR checked out earlier with push access (upstream on the fork's URL) is not recognised and gets pr-N; safe, only a second branch.
  const inUse = (await exec('git', ['worktree', 'list', '--porcelain'], p.path)).split('\n')
  // git keeps `feature` and `feature/x` apart as a file and a folder: a name either side of a branch here is refused.
  const heads = (await exec('git', ['for-each-ref', '--format=%(refname)', 'refs/heads'], p.path)).split('\n')
  const nested = (branch: string) => heads.some((r) => r && (r.startsWith(`refs/heads/${branch}/`) || `refs/heads/${branch}`.startsWith(`${r}/`)))
  const cfg = (branch: string, k: string) => exec('git', ['config', `branch.${branch}.${k}`], p.path).then(lineOf, () => '')
  const tracks = async (branch: string, merge: string) => (await cfg(branch, 'remote')) === p.remote && (await cfg(branch, 'merge')) === merge
  // A closed PR's branch of ours (opened before, its worktree since removed) is taken again while it is at the PR's head.
  let kept = false
  const free = async (branch: string) =>
    !inUse.includes(`branch refs/heads/${branch}`) &&
    !nested(branch) &&
    (await exec('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], p.path).then(
      async (at) => (info.closed ? (kept = at.trim() === head && (await tracks(branch, `refs/pull/${ref.number}/head`))) : info.cross ? (await cfg(branch, 'merge')) === `refs/pull/${ref.number}/head` : tracks(branch, `refs/heads/${info.headRef}`)),
      () => true
    ))
  let local = info.headRef
  for (let n = 1; !(await free(local)); n++) local = `pr-${ref.number}${n > 1 ? `-${n}` : ''}`
  step('create')
  // At the PR head, so setup runs on the PR's code.
  const create = orca.host.call('workspace.create', { projectId: p.id, name: info.headRef, baseBranch: head, open: true }).then(({ workspaceId }) => (seen.add(workspaceId), workspaceId))
  holdAutoOpen.add(create)
  const workspaceId = await create.finally(() => holdAutoOpen.delete(create))
  const ws = (await orca.host.call('workspace.list')).workspaces.find((w) => w.id === workspaceId)
  if (!ws) throw new Error(coded('gh.local.lost'))
  step('checkout')
  const made = ws.branch?.replace(/^refs\/heads\//, '')
  if (info.closed && made) {
    // Ours, at the same head: the worktree goes onto it as it is (its config and reflog kept). The branch Orca made stays:
    // nothing here deletes a branch.
    if (kept) await exec('git', ['switch', local], ws.path)
    else if (made !== local) await exec('git', ['branch', '-m', made, local], ws.path)
    await exec('git', ['config', `branch.${local}.remote`, p.remote], ws.path)
    await exec('git', ['config', `branch.${local}.merge`, `refs/pull/${ref.number}/head`], ws.path)
  }
  if (info.closed) {
    step('open')
    return { file: await open(ws.path), workspaceId, created: true }
  }
  await exec('gh', ['pr', 'checkout', String(ref.number), '--repo', `${ref.owner}/${ref.repo}`, ...(local !== info.headRef ? ['--branch', local] : [])], ws.path)
  if (!info.cross) await exec('git', ['branch', `--set-upstream-to=${p.remote}/${info.headRef}`], ws.path)
  // -d refuses a branch that holds anything not on the PR branch, so nothing is lost.
  if (made && made !== local) await exec('git', ['branch', '-d', made], ws.path).catch(() => '')
  step('open')
  return { file: await open(ws.path), workspaceId, created: true }
}
