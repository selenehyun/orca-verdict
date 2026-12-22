import type { OrcaWorkerApi } from 'orca/worker'
import { fetchRemotes } from './agent-session'
import { GhError, ghExec, githubCom, viewerNow, type PrRef } from './github'
import { jsonSize, parsePrUrl, repoOfRemote } from './gh-model'
import { coded, codeOf } from './i18n'
import { run } from './pr-local'
import type { PrAttention, PrProject, PrResult, PrTab, SidebarPr } from 'orca'

type Project = { id: string; path: string; name: string }
type Group = { key: string; projects: Project[] }
type Projects = { groups: Group[]; failed: PrProject[]; truncated: boolean }
type Node = {
  number: number
  title: string
  author: { login: string } | null
  updatedAt: string
  isDraft: boolean
  reviewDecision: string | null
  headRefOid: string
  reviews: { nodes: ({ commit: { oid: string } | null } | null)[] | null } | null
  commits: { nodes: ({ commit: { statusCheckRollup: { state: string } | null } } | null)[] | null }
}
type Connection = {
  nodes: (Node | null)[]
  totalCount?: number
  issueCount?: number
  pageInfo: { hasNextPage: boolean; endCursor: string | null }
}
type PageQuery = { group: Group; after: string | null }
const tabs = ['review', 'mine', 'all'] as const
const PAGE = 20
const GROUPS = 50
const local = (host: string | null) => host === null || host === 'local'
const blank = (key: string, name: string, error: string | null): PrProject =>
  ({ key, name, error, count: 0, rows: [], next: null })
const nameOf = ({ projects }: Group) => projects[0]!.name
const idOf = (ref: PrRef) => `${ref.owner.toLowerCase()}/${ref.repo.toLowerCase()}#${ref.number}`
const safeLogin = (s: string) => {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(s)) throw new Error(coded('prs.account'))
  return s.toLowerCase()
}

async function projectsOf(orca: OrcaWorkerApi, remotes: (path: string) => Promise<string>): Promise<Projects> {
  const { projects, truncated } = await orca.host.call('project.list')
  const all = projects.filter(p => p.kind === 'git' && local(p.hostId)).sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
  const failed: PrProject[] = []
  const groups = new Map<string, Group>()
  const answers = await Promise.allSettled(all.map(p => remotes(p.path)))
  for (const [i, answer] of answers.entries()) {
    const p = all[i]!
    if (answer.status === 'rejected') {
      failed.push(blank(p.id, Array.from(p.name).slice(0, 160).join(''), coded('prs.unreadable')))
      continue
    }
    const fetch = fetchRemotes(answer.value).sort(([a], [b]) => Number(b === 'origin') - Number(a === 'origin'))
    const key = fetch.map(([, url]) => repoOfRemote(url!)).find(repo => repo && parsePrUrl(`${repo}#1`))
    if (!key) continue
    const group = groups.get(key) ?? { key, projects: [] }
    group.projects.push({ id: p.id, path: p.path, name: Array.from(p.name).slice(0, 160).join('') })
    groups.set(key, group)
  }
  return { groups: [...groups.values()], failed, truncated }
}

function row(p: Node, tab: PrTab, account: string): SidebarPr[] {
  const author = p.author?.login ?? ''
  if (tab === 'mine' && author.toLowerCase() !== account) return []
  const attention: PrAttention[] = []
  const checks = p.commits.nodes?.[0]?.commit.statusCheckRollup?.state
  const reviewed = p.reviews?.nodes?.[0]?.commit?.oid
  if (checks === 'FAILURE' || checks === 'ERROR') attention.push('failed')
  if (p.reviewDecision === 'CHANGES_REQUESTED') attention.push('changes')
  if (reviewed && reviewed !== p.headRefOid) attention.push('commits')
  if (p.isDraft) attention.push('draft')
  return [{ number: p.number, title: Array.from(p.title).slice(0, 240).join(''), author: author.slice(0, 100), updated: Date.parse(p.updatedAt), attention }]
}

const FIELDS = `number title author { login } updatedAt isDraft reviewDecision headRefOid
  reviews(author: $viewer, last: 1, states: [APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED]) { nodes { commit { oid } } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`
const PAGE_INFO = 'pageInfo { hasNextPage endCursor }'

/** Search the small subsets directly. Use a repository cursor for All, which may exceed GitHub Search's 1,000-result cap. */
async function fetchBatch(gh: ReturnType<typeof githubCom>, account: string, tab: PrTab, batch: PageQuery[], first = PAGE): Promise<PrProject[]> {
  const definitions = ['$viewer: String!']
  const variables: Record<string, string | null> = { viewer: account }
  const selections = batch.map(({ group, after }, i) => {
    const [owner, repo] = group.key.split('/') as [string, string]
    definitions.push(`$owner${i}: String!, $repo${i}: String!, $after${i}: String`)
    Object.assign(variables, { [`owner${i}`]: owner, [`repo${i}`]: repo, [`after${i}`]: after })
    const repository = `r${i}: repository(owner: $owner${i}, name: $repo${i})`
    if (tab === 'all') return `${repository} { pullRequests(first: ${first}, after: $after${i}, states: OPEN, orderBy: {field: UPDATED_AT, direction: DESC}) { totalCount ${PAGE_INFO} nodes { ${FIELDS} } } }`
    definitions.push(`$q${i}: String!`)
    variables[`q${i}`] = `repo:${group.key} is:pr is:open ${tab === 'mine' ? `author:${account}` : `review-requested:${account}`} sort:updated-desc`
    return `${repository} { id } p${i}: search(type: ISSUE, query: $q${i}, first: ${first}, after: $after${i}) { issueCount ${PAGE_INFO} nodes { ... on PullRequest { ${FIELDS} } } }`
  })
  const reply = await gh.rest<{
    data?: { viewer?: { login: string } } & Record<string, { pullRequests?: Connection } & Connection | null>
    errors?: { message: string; type?: string; path?: string[] }[]
  }>('graphql', { method: 'POST', noWait: true, body: { query: `query(${definitions.join(',')}) { viewer { login } ${selections.join(' ')} }`, variables } })
  const limited = reply.errors?.find(e => e.type === 'RATE_LIMITED')
  if (limited) throw new GhError('rateLimited', limited.message, { retryAt: Date.now() + 60_000 })
  if (reply.errors?.some(e => !e.path) || !reply.data?.viewer) {
    throw new Error(coded('gh.err.graphql', { detail: reply.errors?.[0]?.message ?? '' }))
  }
  if (safeLogin(reply.data.viewer.login) !== account) throw new Error(coded('prs.account'))
  const { data } = reply
  return batch.map(({ group }, i) => {
    const repository = data[`r${i}`]
    const connection = tab === 'all' ? repository?.pullRequests : data[`p${i}`]
    if (!repository || !connection || reply.errors?.some(e => e.path?.[0] === `r${i}` || e.path?.[0] === `p${i}`))
      return blank(group.key, nameOf(group), coded('prs.unreadable'))
    return {
      key: group.key, name: nameOf(group), error: null, count: connection.totalCount ?? connection.issueCount ?? 0,
      next: connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null,
      rows: connection.nodes.flatMap(p => p ? row(p, tab, account) : [])
    }
  })
}

export function sidebarRequests(
  orca: OrcaWorkerApi,
  open: (ref: PrRef, projectPath: string) => Promise<string>,
  show: (workspaceId: string, file: string) => Promise<boolean>,
  io = {
    gh: githubCom(ghExec(undefined, 25_000)),
    remotes: (path: string) => run('git', ['remote', '-v'], path)
  }
) {
  let nextRead = 0
  const opened = new Map<string, { workspace: string; file: string }>()
  let lastOpen: { workspace: string; key: string } | undefined
  let opening = false

  const accountNow = async () => safeLogin(await viewerNow(io.gh, { noWait: true }))
  const current = async () => {
    const open = lastOpen
    const focus = open && await orca.host.call('workspace.readContext')
    return open && open === lastOpen && focus?.workspaceId === open.workspace ? open.key : null
  }
  const result = async <T>(work: () => Promise<T>): Promise<PrResult<T>> => {
    try {
      const value = await work()
      const size = jsonSize(value)
      if (size.values > 9_900 || size.bytes > 500_000) throw new Error(coded('prs.truncated'))
      return { ok: true, value }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      return { ok: false, error: codeOf(message) ? message : coded('gh.err.network', { detail: message.slice(0, 300) }) }
    }
  }
  orca.panels.handle('prs.current', current)
  orca.panels.handle('prs.account', () => result(accountNow))
  orca.panels.handle('prs.read', ({ tab, account: expected, offset = 0 }, { signal }) => result(async () => {
    if (!tabs.includes(tab) || !Number.isSafeInteger(offset) || offset < 0) throw new Error(coded('prs.unreadable'))
    const turn = ++nextRead
    const account = await accountNow()
    const guard = () => {
      if (signal.aborted || turn !== nextRead || (expected && expected !== account)) throw new Error(coded('prs.account'))
    }
    guard()
    const { groups, failed, truncated } = await projectsOf(orca, io.remotes)
    const batch = groups.slice(offset, offset + GROUPS)
    const out: PrProject[] = []
    const first = Math.min(PAGE, Math.max(1, Math.floor(80 / Math.max(1, batch.length))))
    for (let i = 0; i < batch.length; i += 4) {
      guard()
      const chunk = batch.slice(i, i + 4)
      try {
        out.push(...await fetchBatch(io.gh, account, tab, chunk.map(group => ({ group, after: null })), first))
      } catch (e) {
        if (['gh.err.auth', 'gh.err.noGh', 'gh.err.graphql', 'gh.err.rateLimited', 'prs.account'].includes(codeOf((e as Error).message) ?? '')) throw e
        out.push(...chunk.map(group => blank(group.key, nameOf(group), coded('prs.unreadable'))))
      }
    }
    const selected = await current()
    guard()
    if (batch.length && await accountNow() !== account) throw new Error(coded('prs.account'))
    guard()
    const page = {
      at: Date.now(), projects: [...out, ...failed.slice(Math.max(0, offset - groups.length), Math.max(0, offset + GROUPS - groups.length))],
      more: offset + GROUPS < groups.length + failed.length,
      warning: truncated ? coded('prs.truncated') : null
    }
    return { account, list: { [tab]: page }, current: selected }
  }))
  orca.panels.handle('prs.more', ({ account, tab, key, after }, { signal }) => result(async () => {
    if (!tabs.includes(tab) || !parsePrUrl(`${key}#1`) || typeof after !== 'string' || !after || after.length > 1024)
      throw new Error(coded('prs.unreadable'))
    if (await accountNow() !== account || signal.aborted) throw new Error(coded('prs.account'))
    const group = { key, projects: [{ id: '', name: key, path: '' }] }
    const [next] = await fetchBatch(io.gh, account, tab, [{ group, after }])
    if (!next || next.error) throw new Error(next?.error ?? coded('prs.unreadable'))
    if (signal.aborted || await accountNow() !== account) throw new Error(coded('prs.account'))
    return next
  }))
  orca.panels.handle('prs.open', ({ account, key, number }) => result(async () => {
    const ref = parsePrUrl(`${key}#${number}`)
    if (!ref || !account || opening) throw new Error(coded('prs.openFailed'))
    opening = true
    try {
      const [who, registered, { workspaces }, focus] = await Promise.all([
        accountNow(), projectsOf(orca, io.remotes), orca.host.call('workspace.list'), orca.host.call('workspace.readContext')
      ])
      if (account !== who) throw new Error(coded('prs.account'))
      const id = idOf(ref)
      const group = registered.groups.find(p => p.key === key)
      const candidates = workspaces.filter(w => local(w.hostId) && w.kind === 'worktree' && group?.projects.some(p => p.id === w.projectId))
      const previous = opened.get(id)
      if (previous && candidates.some(w => w.id === previous.workspace) && await show(previous.workspace, previous.file)) {
        lastOpen = { workspace: previous.workspace, key: id }
        return id
      }
      const selected = candidates.find(w => focus?.workspaceId === w.id) ??
        group?.projects.map(p => candidates.find(w => p.id === w.projectId && w.path.replace(/[\\/]+$/, '') === p.path.replace(/[\\/]+$/, ''))).find(Boolean)
      if (!selected) throw new Error(coded('prs.workspace'))
      const file = await open(ref, selected.path)
      opened.set(id, { workspace: selected.id, file })
      if (opened.size > 200) opened.delete(opened.keys().next().value!)
      lastOpen = { workspace: selected.id, key: id }
      return id
    } finally {
      opening = false
    }
  }))
  return (ref: PrRef | undefined, workspace: string, file: string) => {
    const key = ref ? idOf(ref) : null
    if (lastOpen?.key === key && lastOpen.workspace === workspace) return
    if (key) {
      opened.set(key, { workspace, file })
      if (opened.size > 200) opened.delete(opened.keys().next().value!)
    }
    lastOpen = key ? { workspace, key } : undefined
    orca.panels.post('prs.active', key, { panel: 'pull-requests' })
  }

}
