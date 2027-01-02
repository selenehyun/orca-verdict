import { askRequests } from './pr-ask'
import { mock } from 'node:test'
import { storage, type JsonValue, type PrFilterSet, type PrPart, type PrTerm } from 'orca'
import { assert, mockHost, mount, mountWorker, test, type MockHost, type TestWorker, type TreeSnapshot } from 'orca/testing'
import { jsonSize } from './gh-model'
import { githubCom, type Exec } from './github'
import { sidebarRequests } from './pr-local'
import { filtersOn } from '../editor/sidebar-prs.check.ts'
import * as sidebar from '../editor/sidebar-prs'

const mine: PrTerm[] = [{ field: 'author', values: ['@me'] }]
const requested: PrTerm[] = [{ field: 'review-requested', values: ['@me'] }]
const unapproved: PrTerm[] = [{ field: 'author', not: true, values: ['@me'] }, { field: 'draft', values: ['false'] }, { field: 'review', not: true, values: ['approved'] }]
const without = (...values: string[]): PrTerm[] => [{ field: 'label', not: true, values }]
/** Sets of filters, and below the search that names the list of each. */
const sets = {
  review: { show: [requested], narrow: [without('WIP', 'DMG')] }, reviewAll: { show: [requested], narrow: [] },
  needsReview: { show: [requested, unapproved], narrow: [without('WIP', 'DMG')] }, needsReviewAll: { show: [requested, unapproved], narrow: [] },
  mine: { show: [mine], narrow: [] }, all: { show: [], narrow: [] }
} satisfies Record<string, PrFilterSet>
const keys = {
  review: 'review-requested:@me -label:"WIP","DMG"', reviewAll: 'review-requested:@me',
  needsReview: '(review-requested:@me OR (-author:@me draft:false -review:approved)) -label:"WIP","DMG"',
  needsReviewAll: '(review-requested:@me OR (-author:@me draft:false -review:approved))', mine: 'author:@me', all: ''
}
type Name = keyof typeof sets
/** What the worker keeps for one of these lists. */
async function kept(worker: TestWorker, name: Name) {
  for (let slot = 0; slot < 6; slot++) {
    const answer = await worker.request('prs.cache', { slot })
    if (answer.key === keys[name]) return answer
  }
  return {}
}
/** The keys of the stored lists. */
const stored = (host: MockHost) => Object.entries(host.data().storage).filter(([key]) => key.startsWith('prs.list')).map(([, list]) => (list as { key: string }).key)
const storedText = (host: MockHost, name: Name) => JSON.stringify(Object.values(host.data().storage).find(list => (list as { key?: string } | null)?.key === keys[name]) ?? '')

const project = (id: string, name: string, hostId = 'local') => ({ id, name, hostId, path: `/seed/${id}`, kind: 'git' })
const workspace = (id: string, projectId: string, path: string) => ({ id, name: id, path, projectId, branch: 'main', hostId: 'local', kind: 'worktree' })
const projects = [project('app', 'App'), project('copy', 'App Copy'), project('denied', 'Denied'), project('offline', 'Offline'), project('ssh', 'SSH', 'ssh:seed')]
const workspaces = [workspace('main-copy', 'copy', '/seed/copy'), workspace('main-app', 'app', '/seed/app'), workspace('work-app', 'app', '/seed/topic'), { ...workspace('main-other', 'other', '/seed/other'), name: 'work-app' }]
const focused = (workspaceId: string) => ({ workspaceId, displayName: workspaces.find(w => w.id === workspaceId)?.name ?? workspaceId, branch: 'main', terminals: [] })
const node = (number: number) => ({
  number, title: `Seed PR ${number}`, author: { login: 'dev' }, createdAt: '2026-12-19T10:00:00Z', updatedAt: '2026-12-21T10:00:00Z',
  labels: { totalCount: 7, nodes: [
    { name: 'bug', color: 'd73a49' }, { name: 'urgent', color: 'e36b25' }, { name: 'infra', color: 'fbca04' },
    { name: 'docs', color: '0969da' }, { name: 'fixtures', color: '5319e7' }, { name: 'overflow', color: '808080' }, { name: '🧪'.repeat(64), color: '808080' }
  ] },
  totalCommentsCount: 12, isDraft: true, reviewDecision: 'CHANGES_REQUESTED', headRefOid: 'new',
  reviews: { nodes: [{ commit: { oid: 'old' } }] }, commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] }
})
const connection = (n: number, more = true) => ({ totalCount: 6537, issueCount: 1, nodes: [node(n)], pageInfo: { hasNextPage: more, endCursor: more ? 'seed-next' : null } })

async function seed(options: { onScope?: (part: { read: number; keys: string[] }) => void; filtered?: (query: string) => ReturnType<typeof node>[]; search?: (query: string, variables: Record<string, unknown>) => unknown; pause?: () => Promise<void>; focus?: string | null; many?: number; limited?: boolean; metadata?: boolean; readableDenied?: boolean; moreSignal?: AbortSignal; count?: number; onViewer?: () => Promise<void>; onRemote?: (path: string) => Promise<void>; storage?: Record<string, JsonValue>; localAccount?: string | null; onAnswer?: () => Promise<void>; onBatch?: (repos: string[]) => Promise<void>; /** What GitHub lists as open for Org/App, a page each. */ open?: () => number[][] } = {}) {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], storage: options.storage, results: {
    'project.list': { projects: options.many ? Array.from({ length: options.many }, (_, i) => project(`p${i}`, `${"🧪".repeat(160)} ${i}`)) : projects, truncated: false },
    'workspace.list': { workspaces, truncated: false },
    'workspace.readContext': options.focus === null ? null : focused(options.focus ?? 'main-other')
  } })
  let account = 'dev'
  let calls = 0
  const opens: string[] = []
  const searches: string[] = []
  const counted: string[] = []
  const remotes: Record<string, string> = {
    '/seed/app': 'origin git@github.com:Org/App.git (fetch)\n',
    '/seed/topic': 'origin git@github.com:Org/App.git (fetch)\n',
    '/seed/other': 'origin git@github.com:Other/App.git (fetch)\n',
    '/seed/copy': 'origin https://github.com/org/app.git (fetch)\n',
    '/seed/denied': 'origin https://github.com/org/denied.git (fetch)\n'
  }
  const gh: Exec = async (args, stdin) => {
    assert.equal(args[1], '--hostname')
    assert.equal(args[2], 'github.com')
    assert.equal(args.at(-1), 'graphql')
    const { variables, query } = JSON.parse(stdin!)
    const login = account
    if (variables.qopen0 || variables.qclosed0) {
      const response = await options.search?.(query, variables)
      return typeof response === 'string' ? { code: 1, stdout: response, stderr: '' } : answer(response)
    }
    const data: Record<string, unknown> = { viewer: { login } }
    if (variables.q0 && !variables.repo0) {
      counted.push(...Object.values(variables) as string[])
      Object.keys(variables).forEach((_, i) => { data[`c${i}`] = { issueCount: options.filtered?.(variables[`q${i}`]).length ?? 10 + i } })
      return answer({ data })
    }
    if (!variables.repo0) {
      await options.onViewer?.()
      return answer({ data })
    }
    const n = ++calls
    if (variables.q0) searches.push(`${/search\(type: (\w+)/.exec(query)?.[1]} ${variables.q0} after ${variables.after0}`)
    if (n === 1 && options.pause) await options.pause()
    if (options.limited && n === 1) {
      return { code: 1, stdout: 'HTTP/2.0 429 Too Many Requests\nRetry-After: 8\n\n{"message":"rate limited"}', stderr: '' }
    }
    if (options.many) {
      const first = Number(/first: (\d+)/.exec(query)?.[1])
      const repos = Object.keys(variables).filter(key => /^repo\d/.test(key)).map(key => variables[key] as string)
      await options.onBatch?.(repos)
      for (let i = 0; variables[`repo${i}`]; i++)
        data[`r${i}`] = { pullRequests: { ...connection(n), totalCount: 20, nodes: Array.from({ length: first }, (_, j) => ({
          ...node(j + 1 + (Number(variables.after0) || 0)), isDraft: false, title: '🧪'.repeat(250), author: { login: '🧪'.repeat(100) },
          labels: { totalCount: 15, nodes: Array.from({ length: Number(/labels\(first: (\d+)\)/.exec(query)?.[1]) }, (_, k) => ({ name: k + '🧪'.repeat(65), color: '5319e7' })) }
        })), pageInfo: { hasNextPage: true, endCursor: String((Number(variables.after0) || 0) + first).padStart(1024, '0') } } }
      return answer({ data })
    }
    assert.equal(variables.repo0, 'app')
    assert.equal(variables.repo1 === undefined || variables.repo1 === 'denied', true)
    const all = query.includes('pullRequests(')
    data.r0 = all ? { pullRequests: connection(n, variables.after0 === null) } : { id: 'seed' }
    if (!all) data.p0 = { ...connection(n), totalCount: undefined, issueCount: options.count ?? 1 }
    if (options.open) {
      const pages = options.open()
      const at = Number(variables.after0 ?? 0)
      const page = { totalCount: pages.flat().length, issueCount: pages.flat().length, nodes: pages[at]!.map(node), pageInfo: { hasNextPage: at + 1 < pages.length, endCursor: String(at + 1) } }
      if (all) data.r0 = { pullRequests: page }
      else data.p0 = page
    }
    if (options.filtered && !all) {
      const nodes = options.filtered(variables.q0)
      data.p0 = { ...connection(n, false), totalCount: undefined, issueCount: nodes.length, nodes }
    }
    if (options.metadata) {
      assert.match(query, /createdAt updatedAt/)
      assert.match(query, /totalCommentsCount/)
      assert.match(query, /labels\(first: \d+\) \{ totalCount nodes \{ name color \} \}/)
      const nodes = [
        node(1),
        ...[['REVIEW_REQUIRED', 'SUCCESS'], ['CHANGES_REQUESTED', 'ERROR'], ['APPROVED', 'EXPECTED']].map(([reviewDecision, state], i) => ({
          ...node(i + 2), isDraft: false, reviewDecision,
          ...(i === 0 ? { labels: {
            totalCount: 12,
            nodes: Array.from({ length: Number(/labels\(first: (\d+)\)/.exec(query)?.[1]) }, (_, k) => ({ name: `label-${k + 1}`, color: '808080' }))
          } } : {}),
          commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] }
        })),
        { ...node(5), author: null, createdAt: undefined, updatedAt: undefined, labels: null, totalCommentsCount: 0,
          isDraft: false, reviewDecision: null, reviews: null, commits: { nodes: [{ commit: { statusCheckRollup: null } }] } }
      ]
      data.p0 = { ...connection(n), issueCount: nodes.length, nodes }
    }
    if (options.readableDenied && variables.repo1 && !githubFailures.has('denied')) {
      data.r1 = { id: 'r1', pullRequests: connection(900) }
      data.p1 = connection(900)
    }
    await options.onAnswer?.()
    return answer({ data, ...(variables.repo1 && (!options.readableDenied || githubFailures.has('denied')) ? { errors: [{ path: ['r1'], message: 'access denied' }] } : {}) })
  }
  const unavailable = new Set<string>()
  const githubFailures = new Set<string>()
  let finish!: (repo?: string, merged?: boolean, viewer?: string) => void
  let opened!: (owner: string, repo: string) => void
  const worker = await mountWorker({ default: orca => {
    const io = { gh: githubCom(gh), localAccount: async () => options.localAccount === undefined ? account : options.localAccount ?? undefined, remotes: async (path: string) => {
      await options.onRemote?.(path)
      if (unavailable.has(path)) throw new Error('unreadable seed')
      if (options.many) return `origin git@github.com:org/${path.split('/').pop()}.git (fetch)\n`
      const value = remotes[path]
      if (!value) throw new Error('unreadable seed')
      return value
    } }
    const panels: typeof orca.panels = { ...orca.panels,
      post(...args: Parameters<typeof orca.panels.post>) {
        if (args[0] === 'prs.searchScope') options.onScope?.(args[1] as { read: number; keys: string[] })
        return orca.panels.post(...args)
      },
      handle(...[name, handler]: Parameters<typeof orca.panels.handle>) {
      return orca.panels.handle(name, (input, ctx) =>
        // The kit gives every caller one id; Orca gives each open panel its own.
        handler(input, { panel: { ...ctx.panel, id: ctx.panel.contributionId },
          signal: name === 'prs.more' && options.moreSignal || ctx.signal }))
    } } as typeof orca.panels
    const sidebar = sidebarRequests({ ...orca, panels }, async (ref, path, { verify }) => {
      await verify()
      opens.push(`${path}#${ref.number}`)
    }, io)
    finish = (repo = 'app', merged = false, viewer = account) => sidebar.reviewed({ owner: 'Org', repo, number: 1 }, viewer, merged)
    opened = (owner, repo) => sidebar.opened({ owner, repo, number: 1 })
  } }, { host })
  return { worker, host, opens, searches, counted, finish, opened, failRemote: (path: string) => unavailable.add(path),
    restoreRemote: (path: string) => unavailable.delete(path), githubFailures, switchTo: (login: string) => { account = login } }
}

const answer = (value: unknown) => ({ code: 0, stdout: `HTTP/2.0 200 OK\nContent-Type: application/json\n\n${JSON.stringify(value)}`, stderr: '' })

test('the worker types an example into the sidebar, and folding the filters ends its timer', async () => {
  const projects = [{ key: 'org/app', name: 'App', count: 1, next: null, error: null,
    rows: [{ number: 1, title: 'Seed PR', author: 'dev' }] }]
  let arrive: (post: { id: number; step: number }) => void = () => {}
  const worker = await mountWorker({ default: orca => askRequests({ ...orca, panels: { ...orca.panels,
    post(...[, payload]: Parameters<typeof orca.panels.post>) { arrive(payload as { id: number; step: number }) }
  } as typeof orca.panels }) })
  const view = await mount(sidebar, { locale: 'en', host: mockHost({ requests: {
    'prs.account': { ok: true, value: 'dev' },
    'prs.counts': { ok: false, error: 'not counted' },
    'prs.read': { ok: true, value: { account: 'dev', current: null, list: { [keys.review]: { at: Date.now(), warning: null, projects } } } },
    'prs.suggest': [{ sentence: '닫기', filters: [{ group: 'show', terms: [{ field: 'state', values: ['closed'] }] }] }],
    // Like Orca, this passes on nothing of a request the panel gave up.
    'prs.hintStep': input => worker.request('prs.hintStep', input)
  } }) })
  arrive = post => { void view.post('prs.hintStep', post) }
  const { setTimeout: timeout, clearTimeout: clear } = globalThis
  // The worker's timers wait for the test. The frame's own are as slow as Orca makes them.
  const waiting = new Map<unknown, () => void>()
  const slow = mock.method(globalThis, 'setTimeout', (fn: () => void, ms = 0) => {
    if (!new Error().stack?.includes('pr-ask')) return timeout(fn, ms >= 50 && ms < 1000 ? 1000 : ms)
    const timer = {}
    waiting.set(timer, fn)
    return timer
  })
  const cleared = mock.method(globalThis, 'clearTimeout', (timer: Parameters<typeof clearTimeout>[0]) => { if (!waiting.delete(timer)) clear(timer) })
  // The kit can defer a commit to keep its 16 ms render interval.
  const until = async (ready: () => boolean) => {
    const deadline = performance.now() + 1000
    while (!ready() && performance.now() < deadline) await new Promise<void>(resolve => timeout(resolve, 1))
    assert.ok(ready(), 'expected the sidebar to render or the worker to wait')
  }
  const hint = () => view.findAll({ type: 'Input' }).find(node => node.props.label === 'Write what to add, change or remove')?.props.placeholder
  const next = async (text: string) => {
    await until(() => waiting.size === 1)
    const [[timer, key]] = waiting as unknown as [[unknown, () => void]]
    waiting.delete(timer)
    key()
    await until(() => hint() === text)
  }
  const fold = () => { void view.press({ type: 'IconButton', label: 'Filters' }) }
  try {
    fold()
    await until(() => waiting.size === 1)
    assert.equal(hint(), 'What to change?')
    for (const text of ['ㄷ', '다']) await next(text)
    await until(() => waiting.size === 1)
    fold()
    await until(() => waiting.size === 0)
    fold()
    // The only example stays once it is whole, and nothing more is asked of the worker.
    for (const text of ['ㄷ', '다', '닫', '닫ㄱ', '닫기']) await next(text)
    await view.settled()
    assert.equal(hint(), '닫기')
    assert.equal(waiting.size, 0)
  } finally {
    await view.unmount()
    slow.mock.restore()
    cleared.mock.restore()
    await worker.deactivate()
  }
})

test('groups distinct local repositories, keeps readable rows and pages All by repository cursor', async () => {
  const { worker } = await seed()
  try {
    const answer = await worker.request('prs.read', { filters: sets.all })
    assert.ok(answer.ok)
    assert.deepEqual(answer.value.list[keys.all]?.projects.map(p => [p.name, p.count, !!p.error]), [['App', 6537, false], ['Denied', 0, true], ['Offline', 0, true]])
    const row = answer.value.list[keys.all]?.projects[0]?.rows[0]
    assert.deepEqual(row, {
      number: 1, title: 'Seed PR 1', author: 'dev', created: 1797674400000, updated: 1797847200000,
      review: 'draft', checks: 'failed', newCommits: true, comments: 12,
      labels: [{ name: 'bug', color: 'd73a49' }, { name: 'urgent', color: 'e36b25' }, { name: 'infra', color: 'fbca04' },
        { name: 'docs', color: '0969da' }, { name: 'fixtures', color: '5319e7' }, { name: 'overflow', color: '808080' },
        { name: '🧪'.repeat(64), color: '808080' }]
    })
    const next = await worker.request('prs.more', { account: 'dev', filters: sets.all, key: 'org/app', after: 'seed-next' })
    assert.ok(next.ok)
    assert.deepEqual(next.value.rows.map(p => p.number), [2])
    assert.equal(next.value.next, null)
    assert.deepEqual(worker.refusals, [])
  } finally {
    worker.deactivate()
  }
})

test('a list by age keeps one name while its search moves with the clock', async () => {
  const { worker, searches } = await seed()
  const filters: PrFilterSet = { show: [], narrow: [[{ field: 'created', values: ['older 2 days'] }]] }
  const realNow = Date.now
  try {
    for (const now of [1798093800000, 1798097400000]) {
      Date.now = () => now
      const answer = await worker.request('prs.read', { filters })
      assert.ok(answer.ok)
      assert.deepEqual(Object.keys(answer.value.list), ['created:older 2 days'])
    }
    assert.deepEqual(searches.map(search => /created:\S+/.exec(search)![0]), ['created:<2026-12-22T06:30:00Z', 'created:<2026-12-22T07:30:00Z'])
  } finally {
    Date.now = realNow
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
    const reading = worker.request('prs.read', { filters: sets.review })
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
      const late = worker.request('prs.read', { filters: sets.review })
      await startedRead
      if (changeAccount) switchTo('someone-else')
      assert.ok((await worker.request('prs.read', { filters: sets.review })).ok)
      release()
      assert.equal((await late).ok, false)

    } finally {
      release()
      worker.deactivate()
    }
  }
})

test('opens in the focused matching worktree or in the main workspace', async () => {
  for (const [focus, expected] of [['work-app', '/seed/topic'], ['main-copy', '/seed/copy'], ['main-other', '/seed/app'], ['unknown-id', '/seed/app'], [null, '/seed/app']] as const) {
    const { worker, opens, host } = await seed({ focus })
    try {
      if (focus === 'unknown-id') host.respond('workspace.readContext', { ...focused('work-app'), workspaceId: focus })
      const input = { account: 'dev', key: 'org/app', number: 318 }
      assert.deepEqual(await worker.request('prs.open', input), { ok: true, value: 'org/app#318' })
      assert.deepEqual(opens, [`${expected}#318`])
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
  const { worker } = await seed({ many: 50 })
  try {
    const result = await worker.request('prs.read', { filters: sets.all })
    assert.ok(result.ok)
    const groups = result.value.list[keys.all]?.projects ?? []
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
  // Three more batches are on their way when GitHub refuses the first. Failed ones are not asked again.
  for (const fail of [false, true]) {
    const others = gate()
    let batches = 0
    const { worker } = await seed({ many: 50, limited: true, onBatch: async () => {
      batches++
      await others.wait
      if (fail) throw new Error('HTTP 502')
    } })
    try {
      const result = await worker.request('prs.read', { filters: sets.all })
      assert.ok(!result.ok)
      assert.match(result.error, /gh.err.rateLimited/)
      assert.match(result.error, /"at":"[^"]+"/)
      others.open()
      for (let i = 0; i < 20; i++) await turn()
      assert.equal(batches, 3)
    } finally {
      worker.deactivate()
    }
  }
})

test('fits 80 fully populated worker rows within the answer and render limits', async () => {
  const { worker } = await seed({ many: 40 })
  try {
    const result = await worker.request('prs.read', { filters: sets.all })
    assert.ok(result.ok)
    const { bytes, values } = jsonSize(result)
    assert.ok(bytes <= 500_000 && values <= 9_900)
    const all = result.value.list[keys.all]!
    assert.equal(all.projects.length, 40)
    assert.equal(all.projects.flatMap(project => project.rows).filter(row => row.labels?.length === 10).length, 80)
    console.log(`Max PR answer: ${bytes} bytes, ${values} values`)
    const count = (tree: TreeSnapshot | string | null): number =>
      tree === null ? 0 : 1 + (typeof tree === 'string' ? 0 : (tree.children ?? []).reduce((n, child) => n + count(child), 0))

    for (const [mode, locale] of [['even', 'en'], ['even-over', 'en'], ['skewed', 'en'], ['skewed-over', 'en'], ['full', 'fr'], ['full', 'pt'], ['full', 'es'], ['full', 'ko'], ['full', 'ja'], ['full', 'zh']] as const) {
      const projects = all.projects.map((project, i) => ({
        ...project,
        rows: [
          ...project.rows.map((row, j) => {
            const index = i * 2 + j
            const length = mode === 'full' ? 10 : mode.startsWith('skewed')
              ? index < 32 ? 10 : Number(index === 32 && mode === 'skewed-over')
              : index === 0 && mode === 'even-over' ? 5 : 4
            return { ...row, labels: row.labels!.slice(0, length), moreLabels: 15 - length }
          }),
          ...(i === 0 ? project.rows.map(row => ({ ...row, number: row.number + 2 })) : [])
        ]
      }))
      const view = await mount(sidebar, { locale, theme: 'dark', host: mockHost({ requests: {
        'prs.account': { ok: true, value: 'dev' },
        'prs.counts': { ok: false, error: 'not counted' },
        'prs.read': { ok: true, value: { ...result.value, list: { [keys.review]: { ...all, projects } } } }
      } }) })
      try {
        assert.equal(view.findAll({ type: 'ListItem' }).length, 80)
        assert.equal(view.findAll({ type: 'Image' }).filter(image => image.props.alt === '').length, 320)
        if (mode === 'even-over' || mode === 'full') {
          assert.equal(view.findAll({ type: 'Text', text: '+11' }).length, 80)
        }
        if (mode.startsWith('skewed')) {
          const rows = view.findAll({ type: 'ListItem' })
          assert.match(rows[0]!.text, /9🧪+ \+5/u)
          assert.match(rows[31]!.text, mode === 'skewed-over' ? /8🧪+ \+6/u : /9🧪+ \+5/u)
          if (mode === 'skewed-over') assert.match(rows[32]!.text, /0🧪+ \+14/u)
        }
        assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
        const tree = view.tree()
        const elements = (node: TreeSnapshot | string | null): TreeSnapshot[] =>
          !node || typeof node === 'string' ? [] : [node, ...(node.children ?? []).flatMap(elements)]
        const row = elements(tree).find(node => node.type === 'ListItem')!
        const timeParents = elements(row).filter(node => node.children?.some(child => typeof child !== 'string' && child.type === 'RelativeTime'))
        assert.equal(timeParents.length, 2)
        for (const parent of timeParents) {
          assert.equal(parent.type, 'Text')
          assert.equal(parent.props?.truncate, true)
          assert.ok(parent.children?.some(child => typeof child !== 'string' && child.type === 'RelativeTime' && child.props?.muted === true))
        }
        const wrapping = elements(row).filter(node => node.props?.wrap && node.children?.some(child => child === timeParents[0] || child === timeParents[1]))
        assert.equal(wrapping.length, 2)
        for (const layout of wrapping) {
          const [words, time] = layout.children as TreeSnapshot[]
          assert.equal(words?.type, 'Text')
          assert.equal(time?.type, 'Text')
          if (layout.type === 'Box') {
            assert.equal(words?.props?.truncate, true)
            assert.match(String(words?.children?.[0]), / ·$/)
          }
          assert.ok(!time.children?.some(child => typeof child === 'string' && child.startsWith(' ·')))
        }
        assert.ok(elements(row).filter(node => node.type === 'RelativeTime').every(node => node.props?.muted === true))
        const nodes = count(tree)
        const renderBytes = jsonSize(tree).bytes
        console.log(`PR page at ${mode} (${locale}): ${renderBytes} render snapshot bytes, ${nodes} nodes incl. text`)
        assert.ok(nodes <= 5_000 && renderBytes <= 512 * 1024)
        if (mode === 'even-over') {
          await view.toggle(view.findAll({ type: 'Collapsible' })[1]!)
          assert.equal(view.findAll({ type: 'Text', text: '+10' }).length, 1)
          assert.equal(view.findAll({ type: 'Text', text: '+11' }).length, 77)
        } else if (mode === 'even') {
          // The longest hidden list, open, on top of the largest page.
          const repos = Array.from({ length: 100 }, (_, i) => ({ key: `org/hidden-${i}`, name: `hidden-${i}` }))
          await storage.set('prs.hidden', repos)
          await view.settled()
          await view.toggle({ type: 'Collapsible', label: /Hidden/ })
          assert.equal(view.findAll({ type: 'Button', text: 'Show' }).length, 100)
          assert.ok(count(view.tree()) <= 5_000)
          assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
          await storage.set('prs.hidden', [])
          await view.settled()
          await view.press({ type: 'Button', text: 'Next' })
          assert.equal(view.findAll({ type: 'Text', text: '+11' }).length, 80)
        }
      } finally {
        await view.unmount()
      }
    }
  } finally {
    worker.deactivate()
  }
})

test('reads GitHub metadata and omits absent worker fields', async () => {
  const { worker } = await seed({ metadata: true })
  try {
    const result = await worker.request('prs.read', { filters: sets.review })
    assert.ok(result.ok)
    const rows = result.value.list[keys.review]?.projects[0]?.rows
    assert.deepEqual(rows?.map(row => [row.review, row.checks]), [
      ['draft', 'failed'], ['required', 'passed'], ['changes', 'failed'], ['approved', 'running'], [undefined, undefined]
    ])
    assert.equal(rows?.[1]?.labels?.length, 10)
    assert.equal(rows?.[1]?.moreLabels, 2)
    assert.deepEqual(rows?.[4], { number: 5, title: 'Seed PR 5', author: '' })
  } finally {
    worker.deactivate()
  }
})

test('renders GitHub metadata and omits absent fields in the sidebar', async () => {
  const rows = (['draft', 'required', 'changes', 'approved'] as const).map((review, i) => ({
    number: i + 1, title: `Seed PR ${i + 1}`, author: 'dev', created: 1797674400000, updated: 1797847200000,
    attention: [] as string[], review, newCommits: true as const, comments: 12,
    checks: (['failed', 'passed', 'failed', 'running'] as const)[i]!,
    labels: i === 1 ? Array.from({ length: 10 }, (_, j) => ({ name: `label-${j + 1}`, color: '808080' })) : node(1).labels.nodes,
    ...(i === 1 ? { moreLabels: 2 } : {})
  }))
  const projects = [{ key: 'org/app', name: 'App', count: 5, next: null, error: null, rows: [
    ...rows, { number: 5, title: 'Seed PR 5', author: '', updated: 1797847200000, attention: [] }
  ] }]
  let failOpen!: (result: { ok: false; error: string }) => void
  let started!: () => void
  const opening = new Promise<void>(resolve => { started = resolve })
  const view = await mount(sidebar, { locale: 'en', theme: 'light', host: mockHost({ requests: {
    'prs.account': { ok: true, value: 'dev' },
    'prs.counts': { ok: false, error: 'not counted' },
    'prs.read': { ok: true, value: { account: 'dev', current: null, list: { [keys.review]: { at: 1797847200000, warning: null, projects } } } },
    'prs.open': () => new Promise(resolve => { failOpen = resolve; started() })
  } }) })
  try {
    const rows = view.findAll({ type: 'ListItem' })
    assert.equal(rows.length, 5)
    assert.match(rows[0]!.text, /Seed PR 1/)
    assert.match(rows[0]!.text, /bug urgent infra docs fixtures overflow 🧪+/)
    for (const [i, status] of ['Draft', 'Review required', 'Changes requested', 'Approved'].entries()) {
      assert.match(rows[i]!.text, new RegExp(`Seed PR ${i + 1}.*opened.*by dev.*${status} · New commits · updated.*12`))
    }
    assert.match(rows[1]!.text, /label-9 label-10 \+2/)
    assert.equal(view.findAll({ type: 'Text', text: /^label-\d+$/ }).length, 10)
    const long = view.find({ type: 'Text', text: '🧪'.repeat(64) })
    assert.equal(long?.props.truncate, true)
    const chip = view.findAll({ type: 'Box', text: '🧪'.repeat(64) }).find(box => box.props.radius === 'full')
    assert.equal(chip?.props.maxWidth, '100%')
    assert.match(rows[4]!.text, /^Open Seed PR 5 #5 updated/)
    const images = view.findAll({ type: 'Image' })
    assert.deepEqual(images.filter(image => !!image.props.alt).map(image => [image.props.src, image.props.alt]), [
      ['editor/pr-row/failed-light.png', 'Checks failed'], ['editor/pr-row/comments-light.png', 'Comments'],
      ['editor/pr-row/open-light.png', 'Open'], ['editor/pr-row/passed-light.png', 'Checks passed'], ['editor/pr-row/comments-light.png', 'Comments'],
      ['editor/pr-row/open-light.png', 'Open'], ['editor/pr-row/failed-light.png', 'Checks failed'], ['editor/pr-row/comments-light.png', 'Comments'],
      ['editor/pr-row/open-light.png', 'Open'], ['editor/pr-row/running-light.png', 'Checks running'], ['editor/pr-row/comments-light.png', 'Comments'],
      ['editor/pr-row/open-light.png', 'Open']
    ])
    assert.ok(images.some(image => image.props.src === 'editor/pr-row/d73a49.png'))
    assert.equal(view.findAll({ type: 'RelativeTime' }).filter(time => time.props.at === 1797674400000).length, 4)
    assert.equal(view.findAll({ type: 'RelativeTime' }).filter(time => time.props.at === 1797847200000).length, 6)
    const draft = { type: 'ListItem', text: /Seed PR 1/ }
    const draftAlt = () => view.findAll({ type: 'Image' }).find(image => image.props.src === 'editor/pr-row/draft-light.png')?.props.alt
    assert.equal(draftAlt(), '')
    assert.equal(rows[0]!.text.match(/Draft/g)?.length, 1)
    const click = view.press(draft)
    await opening
    const redraw = view.rerender()
    await new Promise<void>(resolve => setImmediate(() => resolve()))
    assert.equal(draftAlt(), 'Draft')
    failOpen({ ok: false, error: 'No workspace' })
    await click
    await redraw
    assert.equal(draftAlt(), 'Draft')
    assert.match(view.find(draft)!.text, /No workspace/)
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    failOpen?.({ ok: false, error: 'No workspace' })
    await view.unmount()
  }
})

async function searchFrames(view: Awaited<ReturnType<typeof mount>>, settled: Promise<unknown>, onMatch?: () => void) {
  const contains = (node: TreeSnapshot | string | null, match: (node: TreeSnapshot | string) => boolean): boolean =>
    node !== null && (match(node) || (typeof node !== 'string' && !!node.children?.some(child => contains(child, match))))
  const frames: ('match' | 'pending' | 'empty')[] = []
  let done = false
  void settled.then(() => { done = true }, () => { done = true })
  do {
    const tree = view.tree()
    if (contains(tree, node => typeof node !== 'string' && node.type === 'Input' && node.props?.value === 'Seed PR 1')) {
      frames.push(contains(tree, node => node === 'Seed PR 1') ? 'match' :
        contains(tree, node => typeof node !== 'string' && node.props?.label === 'Searching GitHub…') ? 'pending' : 'empty')
      if (frames.at(-1) === 'match') onMatch?.()
    }
    if (done) break
    await turn()
  } while (true)
  return frames
}

test('an inaccessible repository does not invalidate a fresh list, and switching tabs still reads it', async () => {
  const started = [gate(), gate()]
  const release = [gate(), gate()]
  let remotes = 0
  let phase = 0
  let login = 'dev'
  let relayScope: ((part: { read: number; keys: string[] }) => void) | undefined
  const { worker, host, switchTo } = await seed({ filtered: query => [node(login !== 'dev' ? 3 : query.includes('author:dev') ? 2 : 1)],
    onRemote: async () => { remotes++ }, onScope: part => relayScope?.(part), search: async () => {
    const i = phase
    started[i]?.open()
    await release[i]?.wait
    return { data: {
      viewer: { login }, repo0: { id: 'app' }, repo1: { id: 'denied' },
      open0: { ...connection(1, false), nodes: [] }, closed0: { ...connection(1, false), nodes: [] }
    } }
  } })
  const reads = () => host.callsOf('plugin.request').filter(call => (call as { name: string }).name === 'prs.read')
  const row = { type: 'ListItem', text: /Seed PR 1/ }
  let view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.equal(reads().length, 1)
    assert.ok(view.find({ type: 'Callout', text: /Denied/ }))
    await view.setVisible(false)
    await view.setVisible(true)
    assert.equal(reads().length, 1)
    await storage.set('prs.filters', filtersOn('mine', 'wip'))
    await view.settled()
    assert.equal(reads().length, 2)
    await storage.set('prs.filters', filtersOn('requested', 'wip'))
    await view.settled()
    assert.equal(reads().length, 3)
    // This kit records worker posts. Deliver the early event to the mounted panel as the host does.
    relayScope = part => { void view.post('prs.searchScope', part) }
    const projectReads = host.callsOf('project.list').length
    const remoteReads = remotes
    const startedAt = performance.now()
    let firstMatch: number | undefined
    const typing = view.type({ type: 'Input' }, 'Seed PR 1')
    const settled = Promise.all([typing, started[0]!.wait]).then(() => view.settled())
    const watching = searchFrames(view, settled, () => { firstMatch ??= performance.now() })
    await started[0]!.wait
    await until(() => !!view.find(row)) // The remote answer is still held.
    release[0]!.open()
    const frames = await watching
    assert.equal(host.callsOf('project.list').length - projectReads, 1)
    assert.equal(remotes - remoteReads, projects.filter(p => p.hostId === 'local').length)
    assert.ok(!frames.includes('empty'), frames.join(', '))
    assert.ok(frames.includes('match') && firstMatch !== undefined)
    console.log(`Seeded search: local row observed ${Math.round(firstMatch - startedAt)} ms after typing started`)
    assert.ok(frames.slice(frames.indexOf('match')).every(frame => frame === 'match'))
    relayScope = undefined
    await view.unmount()
    phase = 1
    const restoring = mount(sidebar, { host, locale: 'en' })
    await started[1]!.wait
    release[1]!.open()
    view = await restoring
    const restoredFrames = await searchFrames(view, view.settled())
    assert.equal(reads().length, 3)
    assert.equal(view.valueOf({ type: 'Input' }), 'Seed PR 1')
    assert.ok(!restoredFrames.includes('empty'), restoredFrames.join(', '))
    assert.equal(restoredFrames.at(-1), 'match')
    await view.setVisible(false)
    phase = 2
    switchTo(login = 'another')
    await view.setVisible(true)
    assert.equal(view.find(row), null)
    assert.equal(reads().length, 4)
    assert.deepEqual(Object.entries(host.data().storage).filter(([key]) => key.startsWith('prs.list')).map(([, list]) => (list as { account: string }).account), ['another'])
  } finally {
    release.forEach(g => g.open())
    await view.unmount()
    await worker.deactivate()
  }
})

test('stops at the cache budget, restores the last accepted PR page and can refresh it', async () => {
  const { worker } = await seed({ many: 40 })
  try {
    const tab = 'all' as const
    assert.ok((await worker.request('prs.account', {})).ok)
    const initial = await worker.request('prs.read', { filters: sets[tab] })
    assert.ok(initial.ok)
    let project = initial.value.list[keys.all]!.projects[0]!
    let accepted = 0
    for (let i = 0; i < 10; i++) {
      assert.ok(project.next)
      const next = await worker.request('prs.more', { filters: sets[tab], account: 'dev', key: project.key, after: project.next })
      if (!next.ok) {
        assert.match(next.error, /prs.truncated/)
        break
      }
      project = next.value
      accepted++
    }
    assert.ok(accepted > 0 && accepted < 10)
    const cached = await kept(worker, tab)
    assert.ok(cached.page)
    assert.ok(jsonSize(cached).bytes <= 500_000)
    assert.ok(jsonSize(cached).values <= 9_900)
    assert.deepEqual(cached.page.projects[0]?.rows.slice(-20), project.rows)
    const refreshed = await worker.request('prs.read', { filters: sets[tab] })
    assert.ok(refreshed.ok)
    assert.deepEqual(refreshed.value.list[keys.all]?.projects[0]?.rows, cached.page.projects[0]?.rows)
  } finally {
    await worker.deactivate()
  }
})

test('refresh restores 1,000 rows with wider cursor pages and falls back if rejected', async () => {
  const requests: number[] = []
  const filters = { show: [], narrow: [] }
  let checks = 0
  let mode: 'steady' | 'shifted' | 'rejected' | 'timed-out' | 'cut' | 'limited' = 'steady'
  const worker = await mountWorker({ default: orca => {
    sidebarRequests(orca, async () => {}, {
      localAccount: async () => 'dev',
      remotes: async () => 'origin https://github.com/example/app (fetch)',
      gh: githubCom(async (_, stdin) => {
        const { query, variables } = JSON.parse(stdin!)
        const viewer = { login: 'dev' }
        if (!variables.repo0) {
          checks++
          return answer({ data: { viewer } })
        }
        const first = Number(/pullRequests\(first: (\d+)/.exec(query)?.[1])
        const after = Number(variables.after0)
        requests.push(first)
        if (mode === 'rejected' && first > 20) return answer({ errors: [{ message: 'Query too complex' }] })
        if (mode === 'timed-out' && first > 20) return { code: 1, stdout: 'HTTP/2.0 502 Bad Gateway\n\n', stderr: '' }
        if (mode === 'cut' && first > 20) return { code: 1, stdout: 'HTTP/2.0 200 OK\n\n', stderr: '' }
        if (mode === 'limited' && first > 50) return answer({ data: { viewer, r0: { pullRequests: { totalCount: 1000, nodes: [null], pageInfo: { hasNextPage: true, endCursor: '40' } } } },
          errors: [{ type: 'RESOURCE_LIMITS_EXCEEDED', path: ['r0', 'pullRequests', 'nodes', 0, 'number'], message: 'Resource limits for this query exceeded.' }] })
        // Insertion at the head after the first response shifts the positional cursor by one.
        const shifted = mode === 'shifted' && after > 0
        const total = shifted ? 1001 : 1000
        const end = Math.min(total, after + first)
        const nodes = Array.from({ length: end - after }, (_, i) => {
          const number = after + i + (shifted ? 0 : 1)
          return { number, title: `PR ${number}` }
        })
        return answer({ data: { viewer, r0: { pullRequests: {
          totalCount: total, nodes, pageInfo: {
            hasNextPage: end < total, endCursor: String(end)
          }
        } } } })
      })
    })
  } }, { host: mockHost({ capabilities: ['workspace:read', 'storage:own'], results: {
    'project.list': { projects: [project('app', 'App')], truncated: false }
  } }) })
  try {
    assert.ok((await worker.request('prs.account', {})).ok)
    const read = () => worker.request('prs.read', { filters, account: 'dev' })
    const initial = await read()
    assert.ok(initial.ok)
    const first = initial.value.list['']!.projects[0]!
    let after = first.next
    while (after) {
      const next = await worker.request('prs.more', { filters, account: 'dev', key: 'example/app', after })
      assert.ok(next.ok)
      after = next.value.next
    }

    const expected = Array.from({ length: 1000 }, (_, i) => i + 1)
    for (const [scenario, count] of [['steady', 11], ['shifted', 11], ['rejected', 53], ['timed-out', 53], ['cut', 53], ['limited', 22]] as const) {
      mode = scenario
      requests.length = 0
      checks = 0
      const refreshed = await read()
      assert.ok(refreshed.ok)
      const group = refreshed.value.list['']!.projects[0]!
      assert.deepEqual(group.rows.map(pr => pr.number), expected, scenario)
      assert.equal(group.next, null, scenario)
      assert.equal(requests[0], 20)
      assert.equal(checks, 1, scenario)
      assert.equal(requests.length, count, JSON.stringify(requests))
      assert.equal(requests[1], 100)
      assert.ok(requests.slice(1).every(size => size <= 100))
    }
  } finally {
    worker.deactivate()
  }
})

test('concurrent Load more requests keep both repository pages in the sidebar cache', async () => {
  const hold = gate()
  let paging = false
  let started = 0
  const { worker } = await seed({ many: 2, onBatch: async () => {
    if (!paging) return
    started++
    await hold.wait
  } })
  try {
    const list = { account: 'dev', filters: sets.all }
    assert.ok((await worker.request('prs.account', {})).ok)
    const first = await worker.request('prs.read', list)
    assert.ok(first.ok)
    const projects = first.value.list['']!.projects
    assert.equal(projects.length, 2)
    paging = true
    const requests = projects.map(({ key, next }) => worker.request('prs.more', { ...list, key, after: next! }, { panel: key }))
    await until(() => started === 2)
    hold.open()
    for (const page of await Promise.all(requests)) {
      assert.ok(page.ok)
      assert.equal(page.value.rows[0]?.number, 21)
    }
    const restored = await kept(worker, 'all')
    assert.deepEqual(restored.page?.projects.map(p => p.rows.at(-1)?.number), [40, 40])
  } finally {
    hold.open()
    await worker.deactivate()
  }
})

test('Load more skips the cache when another window refreshed meanwhile, as the same cursor then starts elsewhere', async () => {
  const hold = gate()
  let pages = [[6, 5], [4, 3], [2, 1]]
  let paging = false
  const { worker } = await seed({ open: () => pages, onAnswer: async () => {
    if (!paging) return
    paging = false
    await hold.wait
  } })
  try {
    const list = { account: 'dev', filters: sets.mine }
    assert.ok((await worker.request('prs.account', {})).ok)
    const first = await worker.request('prs.read', list)
    assert.ok(first.ok)
    paging = true
    const more = worker.request('prs.more', { ...list, key: 'org/app', after: '1' }, { panel: 'first' })
    await until(() => !paging)
    pages = [[7, 6], [5, 4], [3, 2], [1]]
    assert.ok((await worker.request('prs.read', list, { panel: 'second' })).ok)
    hold.open()
    assert.ok((await more).ok)
    assert.deepEqual((await kept(worker, 'mine')).page?.projects[0]?.rows.map(pr => pr.number), [7, 6])
  } finally {
    hold.open()
    await worker.deactivate()
  }
})

test('a cancelled Load more cannot commit while the final account check is pending', async () => {
  const controller = new AbortController()
  let pause = false
  let checks = 0
  let release!: () => void
  let started!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  const pending = new Promise<void>(resolve => { started = resolve })
  const { worker } = await seed({ moreSignal: controller.signal, onViewer: async () => {
    if (pause && ++checks === 2) {
      started()
      await waiting
    }
  } })
  try {
    const tab = 'all' as const
    assert.ok((await worker.request('prs.account', {})).ok)
    assert.ok((await worker.request('prs.read', { filters: sets[tab] })).ok)
    const before = await kept(worker, tab)
    pause = true
    const more = worker.request('prs.more', { filters: sets[tab], key: 'org/app', after: 'seed-next', account: 'dev' })
    await pending
    controller.abort()
    release()
    assert.equal((await more).ok, false)
    assert.deepEqual(await kept(worker, tab), before)
  } finally {
    release()
    await worker.deactivate()
  }
})

test('an unreadable remote preserves its old group while other groups refresh and page', async () => {
  const { worker, failRemote } = await seed({ readableDenied: true })
  try {
    const tab = 'all' as const
    assert.ok((await worker.request('prs.account', {})).ok)
    assert.ok((await worker.request('prs.read', { filters: sets[tab] })).ok)
    failRemote('/seed/denied')
    const refresh = await worker.request('prs.read', { filters: sets[tab] })
    assert.ok(refresh.ok)
    const groups = refresh.value.list[keys.all]!.projects
    assert.equal(groups.find(project => project.key === 'org/app')?.rows[0]?.number, 2)
    const denied = groups.find(project => project.key === 'org/denied')
    assert.equal(denied?.rows[0]?.number, 900)
    assert.match(denied?.error ?? '', /prs.unreadable/)
  } finally {
    await worker.deactivate()
  }

  const paged = await seed({ many: 52 })
  try {
    const tab = 'all' as const
    assert.ok((await paged.worker.request('prs.account', {})).ok)
    assert.ok((await paged.worker.request('prs.read', { filters: sets[tab] })).ok)
    paged.failRemote('/seed/p0')
    const next = await paged.worker.request('prs.read', { filters: sets[tab], offset: 50 })
    assert.ok(next.ok)
    assert.deepEqual(next.value.list[keys.all]?.projects.map(project => project.key), ['org/p8', 'org/p9'])
    assert.equal(next.value.list[keys.all]?.stale, undefined)
    paged.failRemote('/seed/p9')
    const partial = await paged.worker.request('prs.read', { filters: sets[tab], offset: 50 })
    assert.ok(partial.ok)
    assert.equal(partial.value.list[keys.all]?.stale, true)
    assert.ok(partial.value.list[keys.all]?.projects.find(project => project.key === 'org/p9')?.rows.length)
  } finally {
    await paged.worker.deactivate()
  }
})

test('a review finished during a worker read leaves the reply and cached tab stale', async () => {
  let release!: () => void
  let waiting!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const started = new Promise<void>(resolve => { waiting = resolve })
  let viewerChecks = 0
  const { worker, finish } = await seed({ readableDenied: true, onViewer: async () => {
    if (++viewerChecks === 5) { waiting(); await gate }
  } })
  try {
    const tab = 'all' as const
    assert.ok((await worker.request('prs.account', {})).ok)
    assert.ok((await worker.request('prs.read', { filters: sets[tab] })).ok)
    const reading = worker.request('prs.read', { filters: sets[tab] })
    await started
    finish()
    release()
    const answer = await reading
    assert.ok(answer.ok)
    assert.equal(answer.value.list[keys.all]?.stale, true)
    assert.equal((await kept(worker, tab)).page?.stale, true)
    const fresh = await worker.request('prs.read', { filters: sets[tab] })
    assert.ok(fresh.ok)
    assert.equal(fresh.value.list[keys.all]?.stale, undefined)
  } finally {
    release()
    await worker.deactivate()
  }
})


test('opening a PR checks the account after waiting for local project discovery', async () => {
  let release!: () => void
  let started!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const reading = new Promise<void>(resolve => { started = resolve })
  const { worker, opens, switchTo } = await seed({ onRemote: async path => {
    if (path === '/seed/app') { started(); await wait }
  } })
  try {
    const open = worker.request('prs.open', { account: 'dev', key: 'org/app', number: 1 })
    await reading
    // Let the original parallel account lookup settle while the remote lookup remains blocked.
    await Promise.resolve()
    switchTo('another')
    release()
    const answer = await open
    assert.ok(!answer.ok)
    assert.match(answer.error, /prs.account/)
    assert.deepEqual(opens, [])
  } finally {
    release()
    await worker.deactivate()
  }
})


test('a reviewed group stays stale after either kind of partial failure until it is read again', async () => {
  for (const failure of ['local', 'github']) {
    const { worker, finish, failRemote, restoreRemote, githubFailures } = await seed({ readableDenied: true })
    try {
      const tab = 'all' as const
      assert.ok((await worker.request('prs.account', {})).ok)
      assert.ok((await worker.request('prs.read', { filters: sets[tab] })).ok)
      finish('denied')
      if (failure === 'local') failRemote('/seed/denied')
      else githubFailures.add('denied')
      const partial = await worker.request('prs.read', { filters: sets[tab] })
      assert.ok(partial.ok)
      const affected = partial.value.list[keys.all]?.projects.find(project => project.key === 'org/denied')
      assert.equal(affected?.rows[0]?.number, 900)
      assert.match(affected?.error ?? '', /prs.unreadable/)
      assert.equal((await kept(worker, tab)).page?.stale, true)
      restoreRemote('/seed/denied')
      githubFailures.clear()
      const recovered = await worker.request('prs.read', { filters: sets[tab] })
      assert.ok(recovered.ok)
      assert.equal(recovered.value.list[keys.all]?.stale, undefined)
      assert.equal(recovered.value.list[keys.all]?.projects.find(project => project.key === 'org/denied')?.error, null)
    } finally {
      await worker.deactivate()
    }
  }
})

test('the review tab searches requested PRs, or those plus every PR still to be approved, and pages and caches each list', async () => {
  const { worker, searches, finish } = await seed()
  const requested = 'ISSUE_ADVANCED repo:org/app is:pr is:open review-requested:dev -label:"WIP","DMG" sort:updated-desc'
  const wider = 'ISSUE_ADVANCED repo:org/app is:pr is:open (review-requested:dev OR (-author:dev draft:false -review:approved)) -label:"WIP","DMG" sort:updated-desc'
  const rows = async (tab: Name) =>
    (await kept(worker, tab)).page?.projects.find(p => p.key === 'org/app')?.rows.map(pr => pr.number)
  try {
    assert.ok((await worker.request('prs.account', {})).ok)
    assert.ok((await worker.request('prs.read', { filters: sets.review })).ok)
    assert.ok((await worker.request('prs.read', { filters: sets.needsReview })).ok)
    assert.ok((await worker.request('prs.more', { account: 'dev', filters: sets.needsReview, key: 'org/app', after: 'seed-next' })).ok)
    assert.deepEqual(searches, [`${requested} after null`, `${wider} after null`, `${wider} after seed-next`])
    assert.deepEqual(await rows('review'), [1])
    assert.deepEqual(await rows('needsReview'), [2, 3])
    finish()
    for (const tab of ['review', 'needsReview'] as const)
      assert.equal((await kept(worker, tab)).page?.stale, true)
  } finally {
    await worker.deactivate()
  }
})

test('the lists with labelled PRs search without a label filter, and page and keep each list by itself', async () => {
  const { worker, searches, host } = await seed()
  const requested = 'ISSUE_ADVANCED repo:org/app is:pr is:open review-requested:dev sort:updated-desc'
  const wider = 'ISSUE_ADVANCED repo:org/app is:pr is:open (review-requested:dev OR (-author:dev draft:false -review:approved)) sort:updated-desc'
  const rows = async (tab: Name) =>
    (await kept(worker, tab)).page?.projects.find(p => p.key === 'org/app')?.rows.map(pr => pr.number)
  try {
    assert.ok((await worker.request('prs.account', {})).ok)
    for (const tab of ['reviewAll', 'needsReviewAll', 'mine'] as const) assert.ok((await worker.request('prs.read', { filters: sets[tab] })).ok)
    assert.ok((await worker.request('prs.more', { account: 'dev', filters: sets.needsReviewAll, key: 'org/app', after: 'seed-next' })).ok)
    assert.deepEqual(searches, [`${requested} after null`, `${wider} after null`,
      'ISSUE_ADVANCED repo:org/app is:pr is:open author:dev sort:updated-desc after null', `${wider} after seed-next`])
    assert.deepEqual(await rows('reviewAll'), [1])
    assert.deepEqual(await rows('needsReviewAll'), [2, 4])
    assert.equal(await rows('review'), undefined)
    await until(() => stored(host).includes(keys.reviewAll) && stored(host).includes(keys.needsReviewAll))
  } finally {
    await worker.deactivate()
  }
})

test('the lists 0.10.0 and older stored under the names of tabs are deleted and never shown', async () => {
  const old = { version: 1, account: 'dev', offset: 0, labels: '', page: { at: 1, warning: null, projects: [] } }
  const names = ['review', 'needsReview', 'reviewAll', 'needsReviewAll', 'mine', 'all', 'reviewInProgress', 'needsReviewInProgress']
  const { worker, host } = await seed({ storage: Object.fromEntries(names.map(name => [`prs.list.${name}`, old])) })
  try {
    for (let slot = 0; slot < 6; slot++) assert.deepEqual(await worker.request('prs.cache', { slot }), {})
    await until(() => !Object.keys(host.data().storage).length)
  } finally {
    await worker.deactivate()
  }
})

test('six lists are kept, the one read longest ago makes room, and a restart keeps that order', async () => {
  const labelled = (name: string) => ({ show: [], narrow: [without(name)] })
  const list = async (worker: TestWorker) => (await Promise.all([0, 1, 2, 3, 4, 5].map(slot => worker.request('prs.cache', { slot })))).map(answer => answer.key).sort()
  const read = async (worker: TestWorker, ...names: string[]) => {
    await worker.request('prs.account', {})
    for (const name of names) {
      assert.ok((await worker.request('prs.read', { filters: labelled(name) })).ok)
      await new Promise(resolve => setTimeout(resolve, 2)) // lists are ordered by when they were read
    }
  }
  const of = (...names: string[]) => names.map(name => `-label:"${name}"`)
  const first = await seed()
  await read(first.worker, 'a', 'b', 'c', 'd', 'e', 'f', 'a', 'g')
  assert.deepEqual(await list(first.worker), of('a', 'c', 'd', 'e', 'f', 'g'))
  await until(() => String(stored(first.host).sort()) === String(of('a', 'c', 'd', 'e', 'f', 'g')))
  const storage = structuredClone(first.host.data().storage) as Record<string, JsonValue>
  await first.worker.deactivate()
  const second = await seed({ storage })
  try {
    assert.deepEqual(await list(second.worker), of('a', 'c', 'd', 'e', 'f', 'g'))
    assert.ok((await second.worker.request('prs.read', {
      filters: { show: [[{ field: 'state', values: ['merged'] }]], narrow: [] }
    })).ok)
    assert.deepEqual(await list(second.worker), of('a', 'c', 'd', 'e', 'f', 'g'))
    assert.deepEqual(stored(second.host).sort(), of('a', 'c', 'd', 'e', 'f', 'g'))
    await read(second.worker, 'h')
    assert.deepEqual(await list(second.worker), of('a', 'd', 'e', 'f', 'g', 'h'))
  } finally {
    await second.worker.deactivate()
  }
})

test('a set of filters with a qualifier or value that is not allowed is never searched', async () => {
  const { worker, searches, counted } = await seed()
  try {
    await worker.request('prs.account', {})
    for (const term of [{ field: 'repo', values: ['org/secret'] }, { field: 'author', values: ['@me is:closed'] }, { field: 'label', values: [] }, null]) {
      const filters = { show: [[term]], narrow: [] } as unknown as PrFilterSet
      assert.equal((await worker.request('prs.read', { filters })).ok, false)
      assert.equal((await worker.request('prs.more', { filters, account: 'dev', key: 'org/app', after: 'seed-next' })).ok, false)
      assert.equal((await worker.request('prs.counts', { account: 'dev', lists: [filters] })).ok, false)
    }
    assert.deepEqual([searches, counted], [[], []])
  } finally {
    await worker.deactivate()
  }
})

test('counts each list in one search over every repository that is not hidden, also right after a restart', async () => {
  const { worker, counted } = await seed()
  try {
    assert.deepEqual(await worker.request('prs.counts', { account: 'dev', lists: [sets.review, sets.mine] }), { ok: true, value: [10, 11] })
    assert.deepEqual(counted, ['(repo:org/app OR repo:org/denied) is:pr is:open review-requested:dev -label:"WIP","DMG"', '(repo:org/app OR repo:org/denied) is:pr is:open author:dev'])
    await worker.request('prs.cache', { hidden: hide('org/denied') })
    assert.ok((await worker.request('prs.counts', { account: 'dev', lists: [sets.mine] })).ok)
    assert.equal(counted[2], '(repo:org/app) is:pr is:open author:dev')
    assert.equal((await worker.request('prs.counts', { account: 'someone-else', lists: [sets.mine] })).ok, false)
  } finally {
    await worker.deactivate()
  }
})

test('counts leave out hidden repositories also when the worker was restarted since they were hidden', async () => {
  const { worker, counted } = await seed()
  try {
    assert.ok((await worker.request('prs.counts', { account: 'dev', lists: [sets.mine], hidden: hide('org/app') })).ok)
    assert.deepEqual(counted, ['(repo:org/denied) is:pr is:open author:dev'])
  } finally {
    await worker.deactivate()
  }
})

test('counts of more than 50 repositories are added up', async () => {
  const { worker, counted } = await seed({ many: 60 })
  try {
    assert.deepEqual(await worker.request('prs.counts', { account: 'dev', lists: [sets.mine] }), { ok: true, value: [21] })
    assert.deepEqual(counted.map(query => query.match(/repo:/g)!.length), [50, 10])
  } finally {
    await worker.deactivate()
  }
})

test('another account gets none of the lists with labelled PRs, kept or stored', async () => {
  const { worker, host, switchTo } = await seed()
  try {
    await worker.request('prs.account', {})
    for (const tab of ['reviewAll', 'needsReviewAll'] as const) assert.ok((await worker.request('prs.read', { filters: sets[tab] })).ok)
    await until(() => stored(host).length === 2)
    switchTo('someone-else')
    assert.ok((await worker.request('prs.account', {})).ok)
    for (const tab of ['reviewAll', 'needsReviewAll'] as const) assert.deepEqual(await kept(worker, tab), {})
    await until(() => !stored(host).length)
  } finally {
    await worker.deactivate()
  }
})

test('two windows reading at once both get their list', async () => {
  let release!: () => void
  let started!: () => void
  const paused = new Promise<void>(resolve => { release = resolve })
  const reading = new Promise<void>(resolve => { started = resolve })
  const { worker } = await seed({ pause: () => { started(); return paused } })
  try {
    const first = worker.request('prs.read', { filters: sets.needsReview }, { panel: 'window-1' })
    await reading
    assert.ok((await worker.request('prs.read', { filters: sets.needsReview }, { panel: 'window-2' })).ok)
    release()
    assert.ok((await first).ok)
  } finally {
    release()
    await worker.deactivate()
  }
})

test('a searched list says when a project has more PRs than GitHub Search returns', async () => {
  for (const [count, warning] of [[1000, null], [1001, /prs.searchLimit/]] as const) {
    const { worker } = await seed({ count })
    try {
      const result = await worker.request('prs.read', { filters: sets.needsReview })
      assert.ok(result.ok)
      const shown = result.value.list[keys.needsReview]?.warning
      if (warning) assert.match(shown ?? '', warning)
      else assert.equal(shown, null)
    } finally {
      await worker.deactivate()
    }
  }
})

test('the focused repository is found by its remote: a worktree, another owner of the same name, or none', async () => {
  for (const [focus, expected] of [['work-app', 'org/app'], ['main-other', 'other/app'], ['unknown-id', null], [null, null]] as const) {
    const { worker, host } = await seed({ focus, onViewer: async () => assert.fail('asked GitHub') })
    try {
      // Two workspaces share this name and branch, so neither is taken for it.
      if (focus === 'unknown-id') host.respond('workspace.readContext', { ...focused('work-app'), workspaceId: focus })
      assert.deepEqual(await worker.request('prs.order', {}), { focused: expected, recent: [] })
    } finally {
      worker.deactivate()
    }
  }
})

test('recent projects are newest first, bounded, kept across a restart and dropped for another account', async () => {
  const first = await seed({ focus: null })
  const recent = async ({ worker }: Pick<typeof first, 'worker'>) => (await worker.request('prs.order', {})).recent
  await first.worker.request('prs.account', {})
  for (let i = 0; i < 25; i++) first.opened('Org', `p${i}`)
  first.opened('org', 'p10')
  const kept = await recent(first)
  assert.equal(kept.length, 20)
  assert.deepEqual(kept.slice(0, 3), ['org/p10', 'org/p24', 'org/p23'])
  assert.equal(first.worker.posts.at(-1)?.event, 'prs.opened')
  const storage = first.host.data().storage as Record<string, JsonValue>
  await first.worker.deactivate()

  const second = await seed({ focus: null, storage })
  try {
    assert.deepEqual(await recent(second), kept)
    await second.worker.request('prs.account', {})
    assert.deepEqual(await recent(second), kept)
    second.switchTo('someone-else')
    await second.worker.request('prs.account', {})
    assert.deepEqual(await recent(second), [])
  } finally {
    await second.worker.deactivate()
  }
})

test('past 50 projects the focused one is read with the first page and keeps its own place on the next', async () => {
  const { worker, host } = await seed({ many: 60 })
  // Sorted by path, p9 comes last.
  host.respond('workspace.list', { workspaces: [workspace('last', 'p9', '/seed/p9')], truncated: false })
  host.respond('workspace.readContext', { ...focused('last') })
  const namesAt = async (offset: number) => {
    const result = await worker.request('prs.read', { filters: sets.all, offset })
    assert.ok(result.ok)
    assert.equal(result.value.list[keys.all]?.more, offset === 0)
    return result.value.list[keys.all]!.projects.map(p => p.key)
  }
  try {
    const first = await namesAt(0)
    assert.equal(first.length, 51)
    assert.equal(first.at(-1), 'org/p9')
    const next = await namesAt(50)
    assert.equal(next.length, 10)
    assert.equal(next.at(-1), 'org/p9')
  } finally {
    worker.deactivate()
  }
})

const partsOf = (worker: { posts: readonly { event: string; payload?: unknown }[] }, read: number) =>
  worker.posts.filter(post => post.event === 'prs.part').map(post => post.payload as PrPart).filter(part => part.read === read)
const turn = () => new Promise<void>(resolve => setImmediate(() => resolve()))
async function until(ready: () => boolean) {
  for (let i = 0; i < 500 && !ready(); i++) await turn()
  assert.ok(ready())
}
const gate = () => {
  let open!: () => void
  return { wait: new Promise<void>(resolve => { open = resolve }), open: () => open() }
}
const repo = (key: string) => key.split('/')[1]!

test('names every project at once, then hands over each batch as it arrives, the current project and recent ones first', async () => {
  const batches: string[][] = []
  const rest = gate()
  const { worker, host, opened } = await seed({ many: 40, onBatch: async repos => {
    batches.push(repos)
    if (!repos.includes('p39')) await rest.wait
  } })
  host.respond('workspace.list', { workspaces: [workspace('here', 'p39', '/seed/p39')], truncated: false })
  host.respond('workspace.readContext', focused('here'))
  opened('org', 'p20')
  opened('org', 'p30')
  try {
    await worker.request('prs.account', {})
    const reading = worker.request('prs.read', { filters: sets.all, account: 'dev', read: 7 })
    await until(() => partsOf(worker, 7).length === 2)
    const [start, first] = partsOf(worker, 7)
    assert.equal(start!.projects.length, 40)
    assert.ok(start!.projects.every(p => p.loading && !p.rows.length))
    assert.deepEqual(start!.start, { more: false })
    // Alone, so no other project can hold it back.
    assert.deepEqual(batches[0], ['p39'])
    assert.deepEqual(batches[1]!.slice(0, 2), ['p30', 'p20'])
    assert.deepEqual(first!.projects.map(p => repo(p.key)), batches[0])
    assert.ok(first!.projects.every(p => p.rows.length === 2 && !p.loading))
    // The free place took one more batch: never more than four at a time.
    await until(() => batches.length === 5)
    for (let i = 0; i < 20; i++) await turn()
    assert.equal(batches.length, 5)
    rest.open()
    const result = await reading
    assert.ok(result.ok)
    assert.deepEqual(result.value.list[keys.all]!.projects.map(p => p.key), start!.projects.map(p => p.key))
    assert.ok(result.value.list[keys.all]!.projects.every(p => p.rows.length === 2 && !p.loading))
    assert.equal(partsOf(worker, 7).length, 12)
  } finally {
    rest.open()
    await worker.deactivate()
  }
})

test('a project that hangs or breaks its whole batch does not hold back or clear the others', async () => {
  const hang = gate()
  mock.timers.enable({ apis: ['setTimeout'] })
  const { worker } = await seed({ many: 8, onBatch: async repos => {
    if (repos.includes('p1')) await hang.wait
    if (repos.includes('p6')) throw new Error('HTTP 502')
  } })
  const arrived = () => partsOf(worker, 1).slice(1).flatMap(part => part.projects)
  try {
    const reading = worker.request('prs.read', { filters: sets.all, account: 'dev', read: 1 })
    await until(() => arrived().length === 4)
    assert.deepEqual(arrived().map(p => [repo(p.key), p.rows.length, !!p.error]).sort(), [['p4', 10, false], ['p5', 10, false], ['p6', 0, true], ['p7', 10, false]])
    mock.timers.tick(8_000)
    await until(() => arrived().length === 7)
    assert.ok(!arrived().some(p => p.key === 'org/p1'))
    hang.open()
    const result = await reading
    assert.ok(result.ok)
    assert.deepEqual(result.value.list[keys.all]!.projects.map(p => [repo(p.key), p.rows.length]), [['p0', 10], ['p1', 10], ['p2', 10], ['p3', 10], ['p4', 10], ['p5', 10], ['p6', 0], ['p7', 10]])
  } finally {
    hang.open()
    mock.timers.reset()
    await worker.deactivate()
  }
})

test('a part keeps the pages loaded earlier, and one too large for a post is split', async () => {
  const { worker } = await seed({ many: 4 })
  try {
    await worker.request('prs.account', {})
    const before = await worker.request('prs.read', { filters: sets.all, account: 'dev', read: 1 })
    assert.ok(before.ok)
    const project = before.value.list[keys.all]!.projects[0]!
    assert.equal(project.rows.length, 20)
    assert.equal(partsOf(worker, 1).length, 5)
    for (const part of partsOf(worker, 1)) assert.ok(jsonSize(part).bytes <= 256 * 1024)
    assert.ok((await worker.request('prs.more', { account: 'dev', filters: sets.all, key: project.key, after: project.next! })).ok)
    assert.ok((await worker.request('prs.read', { filters: sets.all, account: 'dev', read: 2 })).ok)
    const again = partsOf(worker, 2).slice(1).flatMap(part => part.projects).find(p => p.key === project.key)
    assert.equal(again?.rows.length, 40)
  } finally {
    await worker.deactivate()
  }
})

test('a newer read stops the parts of the one before', async () => {
  const hold = gate()
  let batches = 0
  const { worker } = await seed({ many: 4, onBatch: async () => { if (++batches === 1) await hold.wait } })
  try {
    const old = worker.request('prs.read', { filters: sets.all, account: 'dev', read: 1 })
    await until(() => batches === 1)
    assert.ok((await worker.request('prs.read', { filters: sets.all, account: 'dev', read: 2 })).ok)
    hold.open()
    assert.equal((await old).ok, false)
    assert.equal(partsOf(worker, 1).length, 1)
  } finally {
    hold.open()
    await worker.deactivate()
  }
})

test('after a restart the last list is there before any GitHub answer, only for the same account', async () => {
  const first = await seed()
  await first.worker.request('prs.account', {})
  const read = await first.worker.request('prs.read', { filters: sets.all })
  assert.ok(read.ok)
  assert.ok((await first.worker.request('prs.more', { account: 'dev', filters: sets.all, key: 'org/app', after: 'seed-next' })).ok)
  await until(() => JSON.stringify(first.host.data().storage).includes('Seed PR 2'))
  const storage = first.host.data().storage as Record<string, JsonValue>
  await first.worker.deactivate()
  const old = { 'prs.lists.0': { ...storage['prs.lists.0'] as object, version: 0 } } as Record<string, JsonValue>
  const damaged = { 'prs.lists.0': { version: 2, key: '', account: 'dev', offset: 0 } } as Record<string, JsonValue>

  for (const [saved, localAccount, shown, left] of [
    [storage, 'dev', true, true], [storage, 'someone-else', false, false], [storage, null, false, true], [old, 'dev', false, false], [damaged, 'dev', false, false]
  ] as const) {
    const { worker, host } = await seed({ storage: structuredClone(saved), localAccount, onViewer: async () => assert.fail('asked GitHub') })
    try {
      const cached = await kept(worker, 'all')
      assert.equal(cached.page?.at, shown ? read.value.list[keys.all]!.at : undefined)
      assert.equal(cached.page?.stale, shown ? true : undefined)
      assert.deepEqual(cached.page?.projects.find(p => p.key === 'org/app')?.rows.map(pr => pr.number), shown ? [1, 2] : undefined)
      for (let i = 0; i < 20; i++) await turn()
      assert.equal('prs.lists.0' in host.data().storage, left)
    } finally {
      await worker.deactivate()
    }
  }

  // GitHub names another account than gh's own setting.
  const moved = await seed({ storage: structuredClone(storage), localAccount: null })
  try {
    moved.switchTo('someone-else')
    assert.ok((await moved.worker.request('prs.account', {})).ok)
    assert.deepEqual(await kept(moved.worker, 'all'), {})
    await until(() => !('prs.lists.0' in moved.host.data().storage))
  } finally {
    await moved.worker.deactivate()
  }
})

test('a stored list stays under the value limit and leaves out the oldest pull requests', async () => {
  const { worker, host } = await seed({ many: 40 })
  try {
    await worker.request('prs.account', {})
    const read = await worker.request('prs.read', { filters: sets.all })
    assert.ok(read.ok)
    assert.ok(jsonSize(read.value).bytes > 256 * 1024)
    await until(() => 'prs.lists.0' in host.data().storage)
    const stored = host.data().storage['prs.lists.0'] as { page: { projects: { count: number; next: string | null; rows: { number: number }[] }[] } }
    assert.ok(jsonSize(stored).bytes <= 256 * 1024)
    assert.equal(stored.page.projects.length, 40)
    for (const project of stored.page.projects) {
      assert.equal(project.count, 20)
      assert.equal(project.rows.length, 1)
      // Load more would skip what was left out.
      assert.equal(project.next, null)
    }
  } finally {
    await worker.deactivate()
  }
})

test('a damaged recent list is ignored, and the next opened PR repairs it', async () => {
  for (const [saved, kept] of [
    [{ account: 'dev' }, []],
    ['x', []],
    [{ account: 'dev', projects: [null, { key: 'org/kept', at: 1 }] }, ['org/kept']]
  ] as [JsonValue, string[]][]) {
    const { worker, opened } = await seed({ focus: 'work-app', storage: { 'prs.recent': saved } })
    try {
      assert.deepEqual(await worker.request('prs.order', {}), { focused: 'org/app', recent: kept })
      opened('org', 'new')
      assert.deepEqual(await worker.request('prs.order', {}), { focused: 'org/app', recent: ['org/new', ...kept] })
    } finally {
      await worker.deactivate()
    }
  }
})

const hide = (...keys: string[]) => keys.map(key => ({ key, name: repo(key) }))

test('a hidden repository is never asked for, takes no place on a page, and the first batch goes to the next project', async () => {
  const batches: string[][] = []
  const { worker, host } = await seed({ many: 51, onBatch: async repos => { batches.push(repos) } })
  host.respond('workspace.list', { workspaces: [workspace('here', 'p0', '/seed/p0')], truncated: false })
  host.respond('workspace.readContext', focused('here'))
  try {
    await worker.request('prs.account', {})
    const result = await worker.request('prs.read', { filters: sets.all, account: 'dev', read: 3, hidden: hide('org/p0') })
    assert.ok(result.ok)
    assert.deepEqual(batches[0], ['p1', 'p10', 'p11', 'p12'])
    assert.ok(!batches.flat().includes('p0'))
    assert.equal(new Set(batches.flat()).size, 50)
    const page = result.value.list[keys.all]!
    assert.deepEqual([page.projects.length, page.more], [50, false])
    assert.ok(!JSON.stringify(partsOf(worker, 3)).includes('"org/p0"'))
  } finally {
    await worker.deactivate()
  }
})

test('a repository hidden during a read is not asked for any more and its late rows are dropped', async () => {
  const batches: string[][] = []
  const rest = gate()
  const { worker, host } = await seed({ many: 40, onBatch: async repos => { batches.push(repos); await rest.wait } })
  try {
    await worker.request('prs.account', {})
    const reading = worker.request('prs.read', { filters: sets.all, account: 'dev', hidden: [] })
    await until(() => batches.length === 4)
    const asked = batches.flat()
    const waiting = Array.from({ length: 40 }, (_, i) => `p${i}`).filter(name => !asked.includes(name))
    // One already asked for, and more than a whole batch still to come.
    const gone = [asked[0]!, ...waiting.slice(0, 5)]
    await worker.request('prs.cache', { hidden: hide(...gone.map(name => `org/${name}`)) })
    rest.open()
    const result = await reading
    assert.ok(result.ok)
    assert.deepEqual(batches.slice(4).flat().filter(name => gone.includes(name)), [])
    const names = result.value.list[keys.all]!.projects.map(p => repo(p.key))
    assert.equal(names.length, 34)
    assert.deepEqual(names.filter(name => gone.includes(name)), [])
    assert.ok(result.value.list[keys.all]!.projects.every(p => p.rows.length === 2))
    await until(() => 'prs.lists.0' in host.data().storage)
    assert.ok(!storedText(host, 'all').includes(`"org/${asked[0]}"`))
  } finally {
    rest.open()
    await worker.deactivate()
  }
})

test('hiding one and showing another while the last account check runs counts for the answer and the kept list', async () => {
  let change = async () => {}
  const { worker } = await seed({ many: 4, onViewer: () => change() })
  try {
    await worker.request('prs.account', {})
    change = async () => { await worker.request('prs.cache', { hidden: hide('org/p1') }) }
    const result = await worker.request('prs.read', { filters: sets.all, account: 'dev', hidden: hide('org/p2') })
    assert.ok(result.ok)
    const states = (projects: { key: string; loading?: true }[]) => projects.map(p => `${p.key} ${p.loading ? 'loading' : 'read'}`).sort()
    assert.deepEqual(states(result.value.list[keys.all]!.projects), ['org/p0 read', 'org/p2 loading', 'org/p3 read'])
    assert.deepEqual(states((await kept(worker, 'all')).page!.projects), ['org/p0 read', 'org/p2 loading', 'org/p3 read'])
  } finally {
    await worker.deactivate()
  }
})

test('hiding drops the kept and stored rows; shown again, only that repository is read into the fresh list', async () => {
  const batches: string[][] = []
  const { worker, host } = await seed({ many: 6, onBatch: async repos => { batches.push(repos) } })
  try {
    await worker.request('prs.account', {})
    const before = await worker.request('prs.read', { filters: sets.all, account: 'dev', hidden: [] })
    assert.ok(before.ok)
    await worker.request('prs.cache', { hidden: hide('org/p2') })
    assert.deepEqual((await kept(worker, 'all')).page!.projects.map(p => p.key), ['org/p0', 'org/p1', 'org/p3', 'org/p4', 'org/p5'])
    await until(() => !!storedText(host, 'all') && !storedText(host, 'all').includes('org/p2'))

    batches.length = 0
    const after = await worker.request('prs.read', { filters: sets.all, account: 'dev', hidden: [], missing: true })
    assert.ok(after.ok)
    assert.deepEqual(batches, [['p2']])
    const [old, page] = [before.value.list[keys.all]!, after.value.list[keys.all]!]
    assert.equal(page.at, old.at)
    assert.deepEqual(page.projects.map(p => [p.key, p.rows.length, p.loading]), old.projects.map(p => [p.key, p.key === 'org/p2' ? page.projects[2]!.rows.length : p.rows.length, undefined]))
    assert.ok(page.projects[2]!.rows.length > 0)
    assert.deepEqual(page.projects.filter(p => p.key !== 'org/p2'), old.projects.filter(p => p.key !== 'org/p2'))
    // A list that is not fresh is read as a whole.
    batches.length = 0
    assert.ok((await worker.request('prs.read', { filters: sets.all, account: 'dev', hidden: [] })).ok)
    assert.equal(batches.flat().length, 6)
  } finally {
    await worker.deactivate()
  }
})

test('a pull request of a hidden repository still opens and stays hidden', async () => {
  const { worker, opens } = await seed()
  try {
    await worker.request('prs.account', {})
    await worker.request('prs.cache', { hidden: hide('org/app') })
    assert.ok((await worker.request('prs.open', { account: 'dev', key: 'org/app', number: 7 })).ok)
    assert.equal(opens.length, 1)
    const result = await worker.request('prs.read', { filters: sets.review, account: 'dev' })
    assert.ok(result.ok)
    assert.ok(!result.value.list[keys.review]!.projects.some(p => p.key === 'org/app'))
  } finally {
    await worker.deactivate()
  }
})

/** The panel and the worker together, with PRs 1 and 2 open. GitHub goes on listing the merged one, as its search does for some seconds. */
async function merging(run: (at: Awaited<ReturnType<typeof seed>> & {
  view: Awaited<ReturnType<typeof mount>>; hold: () => void; release: () => void; shown: () => unknown[]
  tell: (merged: boolean, viewer?: string) => Promise<void>
}) => Promise<void>) {
  let held = gate()
  held.open()
  const seeded = await seed({ open: () => [[1, 2]], onViewer: () => held.wait })
  const view = await mount(sidebar, { host: seeded.host, locale: 'en' })
  try {
    await run({ ...seeded, view, hold: () => { held = gate() }, release: () => held.open(),
      shown: () => [view.findAll({ type: 'ListItem' }).map(row => /Seed PR \d/.exec(row.text)?.[0]), view.find({ type: 'Badge' })?.text, view.find({ type: 'Button', text: /^Review requested/ })?.text],
      tell: async (merged, viewer) => {
        const before = seeded.worker.posts.length
        seeded.finish('app', merged, viewer)
        for (const post of seeded.worker.posts.slice(before)) if (post.event === 'prs.reviewed') await view.post('prs.reviewed', post.payload as never)
      } })
  } finally {
    held.open()
    await view.unmount()
    await seeded.worker.deactivate()
  }
}
const both = [['Seed PR 1', 'Seed PR 2'], '2', 'Review requested 2']
const left = [['Seed PR 2'], '1', 'Review requested 1']

test('a merged PR leaves the list and its counts before any GitHub answer, and a late search answer does not bring it back', () => merging(async ({ view, hold, release, shown, tell, host, worker, searches }) => {
  assert.deepEqual(shown(), both)
  hold()
  const told = tell(true)
  await until(() => shown()[1] !== '2')
  assert.deepEqual(shown(), left)
  assert.deepEqual([view.find({ type: 'Spinner' }), view.find({ type: 'Skeleton' })], [null, null])
  await until(() => !storedText(host, 'review').includes('Seed PR 1'))
  const before = searches.length
  const posts = worker.posts.length
  release()
  await told
  await until(() => searches.length > before)
  await view.rerender()
  assert.deepEqual(shown(), left)
  const arrived = worker.posts.slice(posts).flatMap(post => post.event === 'prs.part' ? (post.payload as PrPart).projects : []).filter(p => p.rows.length)
  assert.deepEqual(arrived.map(p => [p.count, p.rows.map(pr => pr.number)]), [[1, [2]]])
  const last = await kept(worker, 'review')
  assert.deepEqual(last.page?.projects[0]?.rows.map(pr => pr.number), [2])
  assert.equal(last.page?.projects[0]?.count, 1)
}))

test('a merged PR leaves a hidden panel, and stays away when it is shown', () => merging(async ({ view, shown, tell, searches }) => {
  await view.setVisible(false)
  const before = searches.length
  await tell(true)
  assert.equal(searches.length, before)
  assert.equal(shown()[2], 'Review requested 1')
  await view.setVisible(true)
  assert.deepEqual(shown(), left)
}))

test('a sent review, or a merge by another account than the listed one, takes no row away', () => merging(async ({ shown, tell }) => {
  await tell(false)
  assert.deepEqual(shown(), both)
  await tell(true, 'someone-else')
  assert.deepEqual(shown(), both)
}))

test('a PR merged during a read is not in its answer or the kept list', async () => {
  let checks = 0
  const last = gate()
  const { worker, finish } = await seed({ open: () => [[1, 2]], onViewer: async () => { if (++checks === 3) await last.wait } })
  try {
    await worker.request('prs.account', {})
    assert.ok((await worker.request('prs.read', { filters: sets.review, account: 'dev' })).ok)
    // Its rows are in, and GitHub is asked for the account once more.
    const reading = worker.request('prs.read', { filters: sets.review, account: 'dev', read: 2 })
    await until(() => checks === 3)
    finish('app', true)
    last.open()
    const answer = await reading
    assert.ok(answer.ok)
    const app = answer.value.list[keys.review]!.projects[0]!
    assert.deepEqual([app.count, app.rows.map(pr => pr.number)], [1, [2]])
    assert.deepEqual((await kept(worker, 'review')).page?.projects[0]?.rows.map(pr => pr.number), [2])
  } finally {
    last.open()
    await worker.deactivate()
  }
})

test('a merged PR counts once over several pages, wherever GitHub still lists it', async () => {
  for (const pages of [[[1, 2], [3, 4]], [[2, 3], [1, 4]], [[1], [2, 3, 4]]]) {
    const { worker, finish } = await seed({ open: () => pages })
    try {
      await worker.request('prs.account', {})
      assert.ok((await worker.request('prs.read', { filters: sets.review, account: 'dev' })).ok)
      assert.ok((await worker.request('prs.more', { account: 'dev', filters: sets.review, key: 'org/app', after: '1' })).ok)
      finish('app', true)
      const answer = await worker.request('prs.read', { filters: sets.review, account: 'dev', read: 2 })
      assert.ok(answer.ok)
      const app = answer.value.list[keys.review]!.projects[0]!
      assert.deepEqual([app.count, app.rows.map(pr => pr.number).sort()], [3, [2, 3, 4]])
      const part = partsOf(worker, 2).slice(1).flatMap(part => part.projects).find(p => p.key === 'org/app')
      assert.equal(part?.count, 3)
    } finally {
      await worker.deactivate()
    }
  }
})

test('a merge before this worker has read the stored lists takes the PR out of them', async () => {
  const first = await seed({ open: () => [[1, 2]] })
  await first.worker.request('prs.account', {})
  assert.ok((await first.worker.request('prs.read', { filters: sets.all })).ok)
  await until(() => JSON.stringify(first.host.data().storage).includes('Seed PR 1'))
  const saved = structuredClone(first.host.data().storage) as Record<string, JsonValue>
  await first.worker.deactivate()
  const { worker, finish, host } = await seed({ storage: saved })
  try {
    finish('app', true)
    await until(() => !JSON.stringify(host.data().storage).includes('Seed PR 1'))
    assert.match(JSON.stringify(host.data().storage), /Seed PR 2/)
  } finally {
    await worker.deactivate()
  }
})

test('after a worker restart a merge still reaches the open panel, and only the list of its account', async () => {
  const rows = [1, 2].map(number => ({ number, title: `Seed PR ${number}`, author: 'dev' }))
  const list = { [keys.review]: { at: Date.now(), warning: null, projects: [{ key: 'org/app', name: 'App', count: 2, next: null, error: null, rows }] } }
  const view = await mount(sidebar, { locale: 'en', host: mockHost({ requests: {
    'prs.account': { ok: true, value: 'dev' },
    'prs.counts': { ok: false, error: 'not counted' }, 'prs.read': { ok: true, value: { account: 'dev', current: null, list } }
  } }) })
  // Nothing has asked this worker for the account or a list yet.
  const { worker, finish } = await seed()
  const count = async (viewer: string) => {
    const before = worker.posts.length
    finish('app', true, viewer)
    for (const post of worker.posts.slice(before)) if (post.event === 'prs.reviewed') await view.post('prs.reviewed', post.payload as never)
    return view.find({ type: 'Button', text: /^Review requested/ })?.text
  }
  try {
    await view.setVisible(false) // no read follows
    assert.equal(await count('someone-else'), 'Review requested 2')
    assert.equal(await count('dev'), 'Review requested 1')
  } finally {
    await view.unmount()
    await worker.deactivate()
  }
})

test('a mixed state list shows the union and counts each filter separately', async () => {
  const rows = [
    { ...node(1), state: 'OPEN' }, { ...node(2), state: 'MERGED' }, { ...node(3), state: 'CLOSED' }
  ]
  const { worker } = await seed({ filtered: query => rows.filter(row =>
    (row.state === 'OPEN' && query.includes('is:open author:dev')) ||
    (row.state === 'MERGED' && query.includes('is:merged'))) })
  const merged: PrTerm[] = [{ field: 'state', values: ['merged'] }]
  const filters = [...filtersOn('mine'), { id: 'merged', name: 'Merged', group: 'show' as const, on: true, kept: true, terms: merged }]
  const view = await mount(sidebar, { locale: 'en', host: mockHost({
    storage: { 'prs.filters': filters },
    requests: {
      'prs.account': () => worker.request('prs.account', {}),
      'prs.read': input => worker.request('prs.read', input),
      'prs.counts': input => worker.request('prs.counts', input)
    }
  }) })
  try {
    assert.deepEqual(view.findAll({ type: 'ListItem' }).map(row => /Seed PR \d/.exec(row.text)?.[0]), ['Seed PR 1', 'Seed PR 2'])
    assert.deepEqual(view.findAll({ type: 'Badge' }).map(badge => badge.text), ['2'])
    assert.ok(view.find({ type: 'Button', text: 'Mine 1' }))
    assert.ok(view.find({ type: 'Button', text: 'Merged 1' }))
  } finally {
    view.unmount()
    worker.deactivate()
  }
})

test('an exact project name searches only that project and never reads the next page by itself', async () => {
  const requests: { query: string; variables: Record<string, unknown> }[] = []
  const { worker, host } = await seed({ search: (query, variables) => {
    requests.push({ query, variables })
    const closed0 = {
      issueCount: 3_000,
      nodes: [{ ...node(55), state: 'MERGED', repository: { nameWithOwner: 'Org/App' } }],
      pageInfo: { hasNextPage: true, endCursor: 'closed-next' }
    }
    return { data: { viewer: { login: 'dev' }, repo0: { id: 'app' }, closed0,
      open0: { issueCount: 0, nodes: [], pageInfo: { hasNextPage: false } } } }
  } })
  try {
    const found = await worker.request('prs.search', { account: 'dev', query: 'App' })
    assert.ok(found.ok)
    assert.deepEqual(found.value.projectKeys, ['org/app'])
    assert.deepEqual(found.value.closed.rows.map(({ key, number }) => [key, number]), [['org/app', 55]])
    assert.equal(found.value.closed.count, 3_000)
    assert.equal(found.value.limited, true)
    assert.equal(requests.length, 1)
    assert.equal(/pullRequests\(|repo1:/.test(requests[0]!.query), false)
    assert.match(requests[0]!.query, /closed0: search\(type: ISSUE_ADVANCED, query: \$qclosed0, first: 20,/)
    assert.deepEqual(requests[0]!.variables, {
      owner0: 'org', name0: 'app', qopen0: '(repo:org/app) is:pr is:open sort:updated-desc', afteropen0: null,
      qclosed0: '(repo:org/app) is:pr is:closed sort:updated-desc', afterclosed0: null
    })
    assert.ok(found.value.closed.next)
    const next = await worker.request('prs.search', { account: 'dev', query: 'App', page: { section: 'closed', after: found.value.closed.next } })
    assert.ok(next.ok)
    assert.equal(requests.length, 2)
    assert.deepEqual(requests[1]!.variables, {
      qclosed0: '(repo:org/app) is:pr is:closed sort:updated-desc', afterclosed0: 'closed-next'
    })
    host.respond('project.list', { projects: [], truncated: false })
    const restarted = await worker.request('prs.search', {
      account: 'dev', query: 'App', page: { section: 'closed', after: found.value.closed.next }
    })
    assert.ok(restarted.ok)
    assert.equal(restarted.value.restarted, true)
    assert.deepEqual(restarted.value.closed.rows, [])
    assert.equal(requests.length, 2)
  } finally {
    worker.deactivate()
  }
})

test('a failed search part leaves the number result and the other section', async () => {
  const { worker } = await seed({ search: (_, variables) => {
    assert.equal(variables.name1, undefined)
    if (!variables.qopen0) {
      assert.equal(variables.afterclosed0, null)
      return { data: { viewer: { login: 'dev' }, closed0: { ...connection(21, false), issueCount: 5, nodes: [] } } }
    }
    return {
      data: {
        viewer: { login: 'dev' }, repo0: { pullRequest: { ...node(12), state: 'MERGED' } },
        open0: { ...connection(19, false), nodes: [{ ...node(19), repository: { nameWithOwner: 'org/app' } }] }
      },
      errors: [{ path: ['closed0'], message: 'timeout' }]
    }
  } })
  try {
    const reply = await worker.request('prs.search', { account: 'dev', query: '#12', hidden: hide('org/denied') })
    assert.ok(reply.ok)
    assert.deepEqual(reply.value.exact.map(pr => pr.number), [12])
    assert.deepEqual(reply.value.open.rows.map(pr => pr.number), [19])
    assert.equal(reply.value.missing?.[0]?.section, 'closed')
    assert.ok(reply.value.closed.next)
    const retry = await worker.request('prs.search', { account: 'dev', query: '#12', hidden: hide('org/denied'),
      page: { section: 'closed', after: reply.value.closed.next } })
    assert.ok(retry.ok)
    assert.equal(retry.value.closed.count, 5)
    assert.equal(retry.value.closed.next, null)
    assert.equal(retry.value.missing, undefined)
  } finally {
    worker.deactivate()
  }
})

test('HTTP rate limits pause both new and paged searches until the retry time', async () => {
  let now = 1_800_000_000_000
  const clock = mock.method(Date, 'now', () => now)
  let calls = 0
  const { worker } = await seed({ search: () => {
    calls++
    if (calls > 1) return 'HTTP/2.0 429 Too Many Requests\nRetry-After: 60\n\n{"message":"rate limited"}'
    return { data: { viewer: { login: 'dev' }, repo0: { id: 'app' }, open0: connection(1), closed0: connection(2, false) } }
  } })
  try {
    const input = { account: 'dev', query: 'App' }
    const first = await worker.request('prs.search', input)
    assert.ok(first.ok && first.value.open.next)
    const page = { ...input, page: { section: 'open' as const, after: first.value.open.next } }
    for (const search of [page, { ...input, query: 'App cart' }, page]) {
      const reply = await worker.request('prs.search', search)
      assert.ok(!reply.ok && reply.error.includes('gh.err.rateLimited'))
    }
    assert.equal(calls, 2)
    now += 60_000
    await worker.request('prs.search', page)
    assert.equal(calls, 3)
  } finally {
    worker.deactivate()
    clock.mock.restore()
  }
})

test('a filter chosen right before the sidebar closes is read when it opens again', async () => {
  const { worker, host } = await seed({ readableDenied: true })
  const reads = () => host.callsOf('plugin.request').filter(call => (call as { name: string }).name === 'prs.read').length
  let view = await mount(sidebar, { host, locale: 'en' })
  try {
    await storage.set('prs.filters', filtersOn('mine', 'wip'))
    await view.settled()
    assert.equal(reads(), 2)
    void storage.set('prs.filters', filtersOn('requested', 'wip'))
    await view.unmount()
    view = await mount(sidebar, { host, locale: 'en' })
    await view.settled()
    assert.equal(reads(), 3)
    await view.unmount()
    // Nothing changed since: the fresh list is enough.
    view = await mount(sidebar, { host, locale: 'en' })
    await view.settled()
    assert.equal(reads(), 3)
  } finally {
    await view.unmount()
    worker.deactivate()
  }
})
