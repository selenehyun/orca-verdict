import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { jsonSize } from './gh-model'
import { REVIEW_EXT } from './build.mjs'
import { githubCom, type Exec } from './github'
import { sidebarRequests } from './sidebar-prs'

const project = (id: string, name: string, hostId = 'local') => ({ id, name, hostId, path: `/seed/${id}`, kind: 'git' })
const workspace = (id: string, projectId: string, path: string) => ({ id, name: id, path, projectId, branch: 'main', hostId: 'local', kind: 'worktree' })
const projects = [project('app', 'App'), project('copy', 'App Copy'), project('denied', 'Denied'), project('offline', 'Offline'), project('ssh', 'SSH', 'ssh:seed')]
const workspaces = [workspace('main-copy', 'copy', '/seed/copy'), workspace('main-app', 'app', '/seed/app'), workspace('work-app', 'app', '/seed/topic'), { ...workspace('main-other', 'other', '/seed/other'), name: 'work-app' }]
const focused = (workspaceId: string) => ({ workspaceId, displayName: workspaces.find(w => w.id === workspaceId)?.name ?? workspaceId, branch: 'main', terminals: [] })
const node = (number: number) => ({
  number, title: `Seed PR ${number}`, author: { login: 'dev' }, updatedAt: '2026-12-21T10:00:00Z',
  isDraft: true, reviewDecision: 'CHANGES_REQUESTED', headRefOid: 'new',
  reviews: { nodes: [{ commit: { oid: 'old' } }] }, commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] }
})
const connection = (n: number, more = true) => ({ totalCount: 6537, issueCount: 1, nodes: [node(n)], pageInfo: { hasNextPage: more, endCursor: more ? 'seed-next' : null } })

async function seed(options: { pause?: () => Promise<void>; focus?: string | null; many?: boolean; limited?: boolean } = {}) {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], results: {
    'project.list': { projects: options.many ? Array.from({ length: 50 }, (_, i) => project(`p${i}`, `Project ${i}`)) : projects, truncated: false },
    'workspace.list': { workspaces, truncated: false },
    'workspace.readContext': options.focus === null ? null : focused(options.focus ?? 'main-other')
  } })
  let account = 'dev'
  let calls = 0
  const opens: string[] = []
  const shows: string[] = []
  const remotes: Record<string, string> = {
    '/seed/app': 'origin git@github.com:Org/App.git (fetch)\n',
    '/seed/copy': 'origin https://github.com/org/app.git (fetch)\n',
    '/seed/denied': 'origin https://github.com/org/denied.git (fetch)\n'
  }
  const gh: Exec = async (args, stdin) => {
    assert.equal(args[1], '--hostname')
    assert.equal(args[2], 'github.com')
    assert.equal(args.at(-1), 'graphql')
    const { variables, query } = JSON.parse(stdin!)
    const login = account
    const data: Record<string, unknown> = { viewer: { login } }
    if (!variables.repo0) return answer({ data })
    const n = ++calls
    if (n === 1 && options.pause) await options.pause()
    if (options.limited) {
      if (n !== 1) throw new Error('unexpected batch after rate limit')
      return { code: 1, stdout: 'HTTP/2.0 429 Too Many Requests\nRetry-After: 8\n\n{"message":"rate limited"}', stderr: '' }
    }
    if (options.many) {
      const first = Number(/first: (\d+)/.exec(query)?.[1])
      for (let i = 0; variables[`repo${i}`]; i++)
        data[`r${i}`] = { pullRequests: { ...connection(n), totalCount: 20, nodes: Array.from({ length: 20 }, (_, j) => node(j + 1)).slice(0, first) } }
      return answer({ data })
    }
    assert.equal(variables.repo0, 'app')
    assert.equal(variables.repo1 === undefined || variables.repo1 === 'denied', true)
    const all = query.includes('pullRequests(')
    data.r0 = all ? { pullRequests: connection(n, variables.after0 === null) } : { id: 'seed' }
    if (!all) data.p0 = { ...connection(n), totalCount: undefined }
    return answer({ data, ...(variables.repo1 ? { errors: [{ path: ['r1'], message: 'access denied' }] } : {}) })
  }
  const worker = await mountWorker({ default: orca => {
    const io = { gh: githubCom(gh), localAccount: async () => account, remotes: async (path: string) => {
      if (options.many) return `origin git@github.com:org/${path.split('/').pop()}.git (fetch)\n`
      const value = remotes[path]
      if (!value) throw new Error('unreadable seed')
      return value
    } }
    sidebarRequests(orca, async (ref, path) => {
      opens.push(`${path}#${ref.number}`)
      return `.orca/reviews/seed${REVIEW_EXT}`
    }, async (id, file) => {
      shows.push(`${id}:${file}`)
      return true
    }, io)
  } }, { host })
  return { worker, host, opens, shows, switchTo: (login: string) => { account = login } }
}

const answer = (value: unknown) => ({ code: 0, stdout: `HTTP/2.0 200 OK\nContent-Type: application/json\n\n${JSON.stringify(value)}`, stderr: '' })

test('groups distinct local repositories, keeps readable rows and pages All by repository cursor', async () => {
  const { worker } = await seed()
  try {
    const answer = await worker.request('prs.read', { tab: 'all' })
    assert.ok(answer.ok)
    assert.deepEqual(answer.value.list.all?.projects.map(p => [p.name, p.count, !!p.error]), [['App', 6537, false], ['Denied', 0, true], ['Offline', 0, true]])
    const row = answer.value.list.all?.projects[0]?.rows[0]
    assert.deepEqual(row?.attention, ['failed', 'changes', 'commits', 'draft'])
    const next = await worker.request('prs.more', { account: 'dev', tab: 'all', key: 'org/app', after: 'seed-next' })
    assert.ok(next.ok)
    assert.deepEqual(next.value.rows.map(p => p.number), [2])
    assert.equal(next.value.next, null)
    assert.deepEqual(worker.refusals, [])
  } finally {
    worker.deactivate()
  }
})

test('refuses a read if the active account changes without another panel request', async () => {
  let started!: () => void
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const entered = new Promise<void>(resolve => { started = resolve })
  const { worker, switchTo } = await seed({ pause: () => { started(); return pending } })
  try {
    const reading = worker.request('prs.read', { tab: 'review' })
    await entered
    switchTo('someone-else')
    release()
    assert.equal((await reading).ok, false)
  } finally {
    release()
    worker.deactivate()
  }
})

test('late worker results cannot replace a newer list or a newer account', async () => {
  for (const changeAccount of [false, true]) {
    let release!: () => void
    let started!: () => void
    const paused = new Promise<void>(resolve => { release = resolve })
    const startedRead = new Promise<void>(resolve => { started = resolve })
    const { worker, switchTo } = await seed({ pause: () => { started(); return paused } })
    try {
      const late = worker.request('prs.read', { tab: 'review' })
      await startedRead
      if (changeAccount) switchTo('someone-else')
      assert.ok((await worker.request('prs.read', { tab: 'review' })).ok)
      release()
      assert.equal((await late).ok, false)

    } finally {
      release()
      worker.deactivate()
    }
  }
})

test('opens in the focused matching worktree or in the main workspace and reuses a review', async () => {
  for (const [focus, expected] of [['work-app', '/seed/topic'], ['main-copy', '/seed/copy'], ['main-other', '/seed/app'], ['unknown-id', '/seed/app'], [null, '/seed/app']] as const) {
    const { worker, opens, shows, host } = await seed({ focus })
    try {
      if (focus === 'unknown-id') host.respond('workspace.readContext', { ...focused('work-app'), workspaceId: focus })
      const input = { account: 'dev', key: 'org/app', number: 318 }
      assert.deepEqual(await worker.request('prs.open', input), { ok: true, value: 'org/app#318' })
      assert.deepEqual(opens, [`${expected}#318`])
      assert.ok((await worker.request('prs.open', input)).ok)
      assert.equal(opens.length, 1)
      assert.deepEqual(shows, [`${workspaces.find(w => w.path === expected)?.id}:.orca/reviews/seed${REVIEW_EXT}`])
      assert.deepEqual(host.callsOf('workspace.create'), [])
      if (focus === 'main-copy') {
        host.respond('workspace.readContext', { ...focused(focus), workspaceId: 'another-id-format' })
        assert.equal(await worker.request('prs.current', {}), null)
      }
    } finally {
      worker.deactivate()
    }
  }
})

test('bounds the reply from 50 repositories and preserves their counts', async () => {
  const { worker } = await seed({ many: true })
  try {
    const result = await worker.request('prs.read', { tab: 'all' })
    assert.ok(result.ok)
    const groups = result.value.list.all?.projects ?? []
    assert.equal(groups.length, 50)
    assert.equal(groups.reduce((sum, group) => sum + group.count, 0), 1_000)
    assert.equal(groups.reduce((sum, group) => sum + group.rows.length, 0), 50)
    assert.ok(jsonSize(result).values < 10_000)
    assert.ok(jsonSize(result).bytes < 512 * 1024)
  } finally {
    worker.deactivate()
  }
})

test('stops after a GitHub rate-limit response and returns the retry time', async () => {
  const { worker } = await seed({ many: true, limited: true })
  try {
    const result = await worker.request('prs.read', { tab: 'all' })
    assert.ok(!result.ok)
    assert.match(result.error, /gh.err.rateLimited/)
    assert.match(result.error, /"at":"[^"]+"/)
  } finally {
    worker.deactivate()
  }
})
