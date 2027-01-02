import { mock } from 'node:test'
import { settings, storage, type PrFilter, type PrFilterChange, type PrListKey, type PrOrder, type PrProject, type PrRead, type PrResult, type PrView } from 'orca'
import { assert, mockHost, mount, mountWorker, test, type MockHost, type TreeSnapshot } from 'orca/testing'
import * as sidebar from './sidebar-prs'
import scenarios, { answer, asked, filtersOn, keys, listRequests, samples, searchSample, seeded, type Seeded } from './sidebar-prs.check.ts'
import { searchOf } from '../src/pr-filters'
import { sortedListKey } from '../src/pr-sort'
import { githubCom } from '../src/github'
import { sidebarRequests } from '../src/pr-local'

type Drawn = { type: string; props: { title?: string; label?: string; description?: string; value?: string; checked?: boolean; children?: unknown; onChange(value: string | boolean): void } }
function drawn(node: unknown, type: string, title: string): Drawn | undefined {
  if (Array.isArray(node)) return node.map(child => drawn(child, type, title)).find(Boolean)
  if (!node || typeof node !== 'object') return
  const element = node as Drawn
  return element.type === type && (element.props.title ?? element.props.label ?? '').includes(title) ? element : drawn(element.props?.children, type, title)
}

/** The filters that ask for each sample list. */
const ON: Record<Seeded, string[]> = {
  review: ['requested', 'wip'], reviewAll: ['requested'], needsReview: ['requested', 'unapproved', 'wip'], needsReviewAll: ['requested', 'unapproved'],
  unapproved: ['unapproved', 'wip'], unapprovedAll: ['unapproved'], mine: ['mine', 'wip'], mineAll: ['mine'], all: ['wip'], everything: []
}
/** Changes all filters in one go, as another window does. */
async function choose(view: { settled(): Promise<unknown> }, name: Seeded) {
  await storage.set('prs.filters', filtersOn(...ON[name]))
  await view.settled()
}
const button = (text: RegExp) => ({ type: 'Button', text })

test('oldest opened starts at the first GitHub row and keeps that order on the next page', async () => {
  const worker = await mountWorker({ default: orca => {
    sidebarRequests(orca, async () => {}, {
      localAccount: async () => 'dev',
      remotes: async () => 'origin https://github.com/example/web (fetch)',
      gh: githubCom(async (_, stdin) => {
        const { query, variables } = JSON.parse(stdin!)
        const ordered = query.includes('field: CREATED_AT, direction: ASC')
        const after = variables.after0
        const number = ordered ? (after ? 2 : 1) : 40
        const pullRequests = { totalCount: 40, nodes: [{ number, title: `PR ${number}` }],
          pageInfo: { hasNextPage: !after, endCursor: !after ? 'page-2' : null } }
        const data = { viewer: { login: 'dev' }, r0: { pullRequests } }
        return { code: 0, stdout: `HTTP/2.0 200 OK\nContent-Type: application/json\n\n${JSON.stringify({ data })}`, stderr: '' }
      })
    })
  } }, { host: mockHost({ capabilities: ['workspace:read'], results: {
    'project.list': { projects: [{ id: 'web', name: 'web', path: '/seed/web', hostId: 'local', kind: 'git' }], truncated: false }
  } }) })
  const filters = { show: [], narrow: [] }
  try {
    const first = await worker.request('prs.read', { filters, sort: 'created-asc', account: 'dev' })
    assert.ok(first.ok)
    const project = Object.values(first.value.list)[0]!.projects[0]!
    assert.equal(project.count, 40)
    assert.equal(project.rows[0]?.number, 1)
    const next = await worker.request('prs.more', { filters, sort: 'created-asc', account: 'dev', key: project.key, after: project.next! })
    assert.ok(next.ok)
    assert.equal(next.value.rows[0]?.number, 2)
  } finally { worker.deactivate() }
})
/** The row of filters above the list, as text. */
const filterRow = () => JSON.stringify(nodes(now(), 'Row').find(row => nodes(row, 'IconButton').some(({ props }) => props.icon === 'filter')))

/** Mounts the panel while a host answer is still pending. The first frame must come without it. */
function mountPending(host: MockHost, copies?: Record<string, unknown>, visible = true) {
  const frames: string[] = []
  let node: unknown
  let painted!: (frame: string) => void
  let late!: ReturnType<typeof setTimeout>
  const firstFrame = Promise.race([
    new Promise<string>(resolve => { painted = resolve }),
    new Promise<never>((_, reject) => { late = setTimeout(() => reject(new Error('Nothing was drawn while the answer was pending')), 2000) })
  ]).finally(() => clearTimeout(late))
  const mounting = mount({
    ...sidebar,
    default: () => {
      const frame = sidebar.default()
      node = frame
      frames.push(JSON.stringify(frame))
      painted(frames[0]!)
      return frame
    }
  }, { host, locale: 'en', visible, persisted: { plugin: copies } })
  // The kit's acts and `mount` resolve only once every answer is in, so reach the drawn controls directly.
  const change = (type: string, value: string | boolean, title = '') => drawn(node, type, title)!.props.onChange(value)
  return { firstFrame, frames, mounting, change }
}

function scopedSearch(keys: string[]) {
  let requested = gate()
  return {
    reply: () => {
      requested.open()
      const reply = searchSample('')
      if (reply.ok) reply.value.projectKeys = keys
      return reply
    },
    settled: async (view: Awaited<ReturnType<typeof mount>>) => {
      await requested.wait
      await view.settled()
      requested = gate()
    }
  }
}

test('filters grouped pull requests, changes filters and opens a row through the bridge', async () => {
  const scope = scopedSearch(samples.review.projects.map(p => p.key))
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests,
    'prs.search': scope.reply,
    'prs.open': input => {
      // The real JSON bridge refuses undefined, including nested keys.
      JSON.stringify(input, (_, value) => { assert.notEqual(value, undefined); return value })
      const { account, key, number } = input
      assert.equal(account, 'dev')
      return { ok: true, value: `${key}#${number}` }
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    const search = { type: 'Input' }
    const retry = { type: 'ListItem', text: /Retry only failed uploads/ }
    assert.ok(view.find(retry))
    assert.ok(view.find({ type: 'Collapsible', label: /infrastructure-release-coordination-and-service-observability/ }))
    assert.ok(view.find({ type: 'ListItem', text: /paused for a maintenance window/ }))
    await view.type(search, 'billing')
    await scope.settled(view)
    assert.equal(view.find(retry), null)
    assert.ok(view.find({ type: 'ListItem', text: /Handle expired payment methods/ }))
    await view.type(search, '#311', { replace: true })
    await scope.settled(view)
    assert.ok(view.findAll({ type: 'Image' }).some(image => image.props.alt === 'Checks failed'))
    assert.deepEqual(view.findAll({ type: 'Badge' }).map(badge => badge.text), [])
    await view.press({ type: 'ListItem', text: /Move checkout totals/ })
    assert.equal(view.find({ type: 'ListItem', text: /Move checkout totals/ })?.props.current, true)
    await view.type(search, '', { replace: true })
    await choose(view, 'mine')
    assert.ok(view.find({ type: 'EmptyState', text: /No PRs match the filters that are on/ }))
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    view.unmount()
  }
})

test('shows a sign-in failure or a partial list alongside its unreadable project', async () => {
  const review = samples.review
  const partial = answer({ review: {
    ...review, projects: [...review.projects, { key: 'example/denied', name: 'Denied', rows: [], count: 0, next: null, error: 'Access denied' }]
  } })
  for (const [requests, expected] of [[scenarios.signedOut.requests, /gh auth login/], [{ ...listRequests, 'prs.read': partial }, /Access denied/]] as const) {
    const view = await mount(sidebar, { host: mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests }), locale: 'en' })
    try {
      assert.ok(view.find({ type: 'Callout', text: expected }), view.summary().join('\n'))
      assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
    } finally {
      view.unmount()
    }
  }
})

test('checks accounts before refresh and shows the reason when opening fails', async () => {
  let release!: () => void
  let started!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const refreshing = new Promise<void>(resolve => { started = resolve })
  let reviewReads = 0
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests,
    'prs.read': async ({ filters }) => {
      if (asked(filters) === 'review' && ++reviewReads > 1) {
        started()
        await wait
      }
      return seeded
    },
    'prs.open': () => ({ ok: false, error: 'The workspace was removed' })
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const retry = { type: 'ListItem', text: /Retry only failed uploads/ }
  try {
    const click = view.press({ type: 'IconButton', label: 'Refresh' })
    await refreshing
    assert.ok(view.find(retry))
    release()
    await click
    assert.ok(view.find(retry))
    await view.press(retry)
    assert.ok(view.find({ type: 'Callout', text: /workspace was removed/ }))
  } finally {
    release()
    view.unmount()
  }
})

test('loads only the chosen list when initially hidden, and rechecks the account when shown again', async () => {
  let account = 'dev'
  const reads: string[] = []
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests,
    'prs.account': () => ({ ok: true, value: account }),
    'prs.counts': ({ account, lists }) => account === 'dev' ? listRequests['prs.counts']({ lists }) : { ok: true, value: [0, 0, 0] },
    'prs.read': ({ filters }) => {
      reads.push(asked(filters))
      return account === 'dev' ? seeded : { ok: true, value: { account, list: {}, current: null } }
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en', visible: false })
  try {
    assert.deepEqual(reads, [])
    await view.setVisible(true)
    assert.deepEqual(reads, ['review'])
    await choose(view, 'mine')
    assert.deepEqual(reads, ['review', 'mine'])
    await view.setVisible(false)
    account = 'another'
    await view.setVisible(true)
    assert.equal(view.find(button(/^Review requested 4/)), null)
    assert.deepEqual(reads, ['review', 'mine', 'mine'])
  } finally {
    view.unmount()
  }
})

test('keeps 50 groups with 20 matches each within the render budget, including during search', async () => {
  const projects = Array.from({ length: 50 }, (_, i) => ({
    key: `example/project-${i}`, name: `Project ${i}`, count: 20, next: null, error: null,
    rows: Array.from({ length: 20 }, (_, j) => ({
      number: j + 1, author: 'dev', title: `Shared PR ${j + 1}`, updated: 1797916902387,
      review: 'draft' as const
    }))
  }))
  const { value } = answer({ review: { ...samples.review, projects } })
  const scope = scopedSearch(projects.map(p => p.key))
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests, 'prs.read': { ok: true, value }, 'prs.search': scope.reply
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.equal(view.findAll({ type: 'Collapsible' }).length, 50)
    assert.equal(view.findAll({ type: 'ListItem' }).length, 50)
    await view.type({ type: 'Input' }, 'Shared PR')
    await scope.settled(view)
    assert.equal(view.findAll({ type: 'ListItem' }).length, 50)
    for (let page = 1; page < 20; page++) await view.press({ type: 'Button', text: 'Next open PRs' })
    assert.ok(view.find({ type: 'List', label: 'Project 49' }))
    assert.deepEqual([...view.refusals, ...view.errors], [])
  } finally {
    view.unmount()
  }
})

test('remote matches include unopened pages, order open before closed, and load more without changing the saved list', async () => {
  const requested = gate()
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests,
    'prs.search': ({ query, page }) => {
      if (!page) {
        requested.open()
        const initial = searchSample(query)
        if (initial.ok) {
          const [row] = initial.value.closed.rows
          initial.value.closed.rows.push(...Array.from({ length: 38 }, (_, i) => ({ ...row!, number: 2000 + i })))
          initial.value.closed.count = 41
        }
        return initial
      }
      assert.deepEqual(page, { section: 'closed', after: 'fixture-more' })
      const next = searchSample('invoice')
      if (next.ok) next.value.closed = { count: 0, next: null, rows: [{
        number: 1220, key: 'example/shop-web', project: 'shop-web', title: 'Add invoice totals', author: 'dev', state: 'merged'
      }] }
      return next
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const input = { type: 'Input' }
  const titles = () => view.findAll({ type: 'ListItem' }).map(row => row.text)
  const before = titles()
  try {
    await view.type(input, 'invoice')
    await requested.wait
    await view.settled()
    const found = titles()
    assert.match(found[0]!, /Send the invoice mail/)
    assert.match(found[1]!, /Show the invoice date/)
    assert.match(found[2]!, /Format the invoice mails/)
    assert.match(found[3]!, /Try a new invoice layout/)
    assert.ok(view.find({ type: 'Text', text: 'Closed PRs' }))
    await view.press({ type: 'Button', text: 'Load more closed PRs' })
    assert.deepEqual(titles(), found)
    await view.press({ type: 'Button', text: 'Next closed PRs' })
    assert.match(titles().at(-1)!, /Add invoice totals/)
    await view.press({ type: 'Button', text: 'Previous closed PRs' })
    assert.deepEqual(titles(), found)
    await view.type(input, '', { replace: true })
    assert.deepEqual(titles(), before)
  } finally {
    view.unmount()
  }
})

test('a number can open a merged PR that was outside the list', async () => {
  const requested = gate()
  const opened: unknown[] = []
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests,
    'prs.search': ({ query }) => { requested.open(); return searchSample(query) },
    'prs.open': input => { opened.push(input); return { ok: true, value: 'example/shop-web#1284' } }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.type({ type: 'Input' }, '#1284')
    await requested.wait
    await view.settled()
    assert.ok(view.findAll({ type: 'Image' }).some(image => image.props.alt === 'Merged'))
    await view.press({ type: 'ListItem', text: /Round totals per line/ })
    assert.deepEqual(opened, [{ account: 'dev', key: 'example/shop-web', number: 1284 }])
  } finally {
    view.unmount()
  }
})

test('a late sidebar search cannot replace the newer search results', async () => {
  const oldStarted = gate()
  const releaseOld = gate()
  const newStarted = gate()
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests,
    'prs.search': async ({ query }) => {
      if (query === 'invoice') { oldStarted.open(); await releaseOld.wait }
      else newStarted.open()
      return searchSample(query)
    }
  } })
  const { mounting, change } = mountPending(host)
  const view = await mounting
  try {
    change('Input', 'invoice')
    await oldStarted.wait
    change('Input', '#1284')
    await newStarted.wait
    releaseOld.open()
    await view.settled()
    assert.ok(view.find({ type: 'ListItem', text: /Round totals per line/ }))
    assert.equal(view.find({ type: 'ListItem', text: /Format the invoice mails/ }), null)
  } finally {
    releaseOld.open()
    view.unmount()
  }
})

for (const gap of [150, 250]) {
  test(`ten letters ${gap} ms apart run one search without replacing the rows while typing`, async () => {
    const asked = gate()
    const scopes: string[] = []
    const remotes: string[] = []
    const searches: string[] = []
    const workerHost = mockHost({ capabilities: ['workspace:read'], results: {
      'project.list': { projects: ['billing', 'web'].map(name => ({
        id: name, name, path: `/seed/${name}`, hostId: 'local', kind: 'git'
      })), truncated: false }
    } })
    const worker = await mountWorker({ default: orca => {
      sidebarRequests(orca, async () => {}, {
        localAccount: async () => 'dev',
        remotes: async path => {
          remotes.push(path)
          return `origin https://github.com/example/${path.split('/').at(-1)} (fetch)`
        },
        gh: githubCom(async (_, stdin) => {
          const { variables } = JSON.parse(stdin!)
          searches.push(variables.qopen0)
          const empty = { issueCount: 0, nodes: [], pageInfo: { hasNextPage: false } }
          const data = { viewer: { login: 'dev' }, repo0: { id: 'billing' }, repo1: { id: 'web' }, open0: empty, closed0: empty }
          return { code: 0, stdout: `HTTP/2.0 200 OK\nContent-Type: application/json\n\n${JSON.stringify({ data })}`, stderr: '' }
        })
      })
    } }, { host: workerHost })
    const { mounting, change } = mountPending(mockHost({
      requests: { ...listRequests, 'prs.search': async input => {
        scopes.push(input.query)
        const answer = await worker.request('prs.search', input)
        asked.open()
        return answer
      } }
    }))
    const view = await mounting
    const titles = () => view.findAll({ type: 'ListItem' }).map(row => row.text)
    const before = titles()
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
      for (let n = 1; n <= 10; n++) {
        change('Input', 'abcdefghij'.slice(0, n))
        if (n < 10) mock.timers.tick(gap)
        await turn()
        assert.deepEqual(scopes, [])
        assert.deepEqual(titles(), before)
      }
      mock.timers.tick(299)
      assert.deepEqual(scopes, [])
      mock.timers.tick(1)
      await asked.wait
      await view.settled()
      assert.deepEqual(scopes, ['abcdefghij'])
      assert.equal(workerHost.callsOf('project.list').length, 1)
      assert.deepEqual(remotes.sort(), ['/seed/billing', '/seed/web'])
      assert.equal(searches.length, 1)
      assert.match(searches[0]!, /"abcdefghij" in:title/)
    } finally {
      mock.timers.reset()
      view.unmount()
      worker.deactivate()
    }
  })
}

test('Enter, more and retry run immediately while clearing cancels the wait', async () => {
  const requests: string[] = []
  const { mounting, change } = mountPending(mockHost({
    requests: { ...listRequests, 'prs.search': ({ query, page }) => {
      requests.push(page ? `more ${query}` : query)
      return searchSample(query)
    } }
  }))
  const view = await mounting
  const input = { type: 'Input' }
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    change('Input', 'invoice')
    await view.submit(input)
    assert.deepEqual(requests, ['invoice'])
    await view.press({ type: 'Button', text: 'Load more closed PRs' })
    assert.deepEqual(requests, ['invoice', 'more invoice'])
    await view.press({ type: 'IconButton', label: 'Refresh' })
    assert.deepEqual(requests, ['invoice', 'more invoice', 'invoice'])
    change('Input', 'unsubmitted')
    change('Input', '')
    mock.timers.tick(300)
    await view.settled()
    assert.deepEqual(requests, ['invoice', 'more invoice', 'invoice'])
    assert.ok(view.find({ type: 'ListItem', text: /Retry only failed uploads/ }))
  } finally {
    mock.timers.reset()
    view.unmount()
  }
})

for (const fails of [false, true]) {
  test(fails ? 'scope removes old remote rows even if the page fails' : 'the new state replaces a hit in the other section', async () => {
    const started = gate()
    const pageStarted = gate()
    const release = gate()
    let readId: number | undefined
    const hit = { number: 77, title: 'Invoice layout', author: 'dev', key: 'example/billing', project: 'Billing' }
    const { mounting, change } = mountPending(mockHost({
      requests: { ...listRequests, 'prs.search': async ({ page, read }) => {
        const answer = searchSample('')
        assert.ok(answer.ok)
        if (!page) {
          started.open()
          answer.value.projectKeys = [hit.key]
          answer.value.open = { rows: [hit], next: 'more', count: 1 }
          return answer
        }
        readId = read
        pageStarted.open()
        await release.wait
        if (fails) return { ok: false, error: 'Offline' }
        answer.value.restarted = true
        answer.value.projectKeys = [hit.key]
        answer.value.closed = { rows: [{ ...hit, state: 'merged' }], next: null, count: 1 }
        return answer
      } }
    }))
    const view = await mounting
    const rows = () => view.findAll({ type: 'ListItem', text: /Invoice layout/ })
    try {
      change('Input', 'invoice')
      await started.wait
      await view.settled()
      assert.equal(rows().length, 1)
      const paging = view.press({ type: 'Button', text: 'Load more open PRs' })
      await pageStarted.wait
      if (fails) {
        assert.ok(readId !== undefined)
        void view.post('prs.searchScope', { read: readId, keys: [] })
      }
      release.open()
      await paging
      await view.settled()
      assert.equal(rows().length, fails ? 0 : 1)
      if (!fails) assert.match(rows()[0]!.text, /Merged/)
    } finally {
      release.open()
      view.unmount()
    }
  })
}

test('clearing while a search waits keeps the original rows and ignores its answer', async () => {
  const started = gate()
  const release = gate()
  const { mounting, change } = mountPending(mockHost({
    requests: { ...listRequests, 'prs.search': async () => {
      started.open()
      await release.wait
      return searchSample('invoice')
    } }
  }))
  const view = await mounting
  const titles = () => view.findAll({ type: 'ListItem' }).map(row => row.text)
  const before = titles()
  try {
    change('Input', 'invoice')
    await started.wait
    change('Input', '')
    release.open()
    await view.settled()
    assert.deepEqual(titles(), before)
  } finally {
    release.open()
    view.unmount()
  }
})

test('updates the selected PR when leaving and returning to its workspace with a loaded list', async () => {
  const id = seeded.value.current
  let current: string | null = id
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests, 'prs.current': () => current
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    const row = { type: 'ListItem', text: /Retry only failed uploads/ }
    assert.equal(view.find(row)?.props.current, true)
    for (const [workspaceId, selected] of [['other', false], ['original', true]] as const) {
      current = selected ? id : null
      await view.emit('workspace.changed', { context: { workspaceId, displayName: workspaceId, branch: 'main', terminals: [] } })
      assert.equal(view.find(row)?.props.current, selected)
    }
  } finally {
    view.unmount()
  }
})

test('switches back to a fresh list and reads its new rows', async () => {
  const reads: string[] = []
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': input => {
      reads.push(asked(input.filters))
      if (reads.length === 3) return answer({ review: { ...samples.review, projects: [partProject('a/fresh', 1, 'changed')] } })
      return listRequests['prs.read'](input)
    }
  } }), locale: 'en' })
  try {
    await choose(view, 'mine')
    await choose(view, 'review')
    assert.deepEqual(reads, ['review', 'mine', 'review'])
    assert.ok(view.find({ type: 'ListItem', text: /changed 1/ }))
  } finally {
    await view.unmount()
  }
})

test('a filter changed while hidden retries the fresh list after a network failure', async () => {
  const reads: string[] = []
  let offline = false
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': input => {
      reads.push(asked(input.filters))
      if (offline) return { ok: false, error: 'GitHub is unavailable' }
      return listRequests['prs.read'](input)
    }
  } }), locale: 'en' })
  try {
    await choose(view, 'mine')
    await view.setVisible(false)
    await choose(view, 'review')
    assert.deepEqual(reads, ['review', 'mine'])
    offline = true
    await view.setVisible(true)
    assert.ok(view.find({ type: 'Callout', text: /GitHub is unavailable/ }))
    assert.ok(view.find({ type: 'ListItem', text: /Retry only failed uploads/ }))
    offline = false
    await view.setVisible(false)
    await view.setVisible(true)
    assert.deepEqual(reads, ['review', 'mine', 'review', 'review'])
    assert.equal(view.find({ type: 'Callout', text: /GitHub is unavailable/ }), null)
  } finally {
    await view.unmount()
  }
})

test('keeps the filters during visibility, workspace and manual refreshes and reconciles the returned rows by key', async () => {
  const base = samples.review
  let at = Date.now()
  let rows = base.projects[0]!.rows
  let account = 'dev'
  let checking = Promise.resolve()
  let checkStarted = () => {}
  let readStarted = () => {}
  let reading = Promise.resolve()
  let failure = ''
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.account': async () => {
      checkStarted()
      await checking
      return { ok: true, value: account }
    },
    'prs.read': async () => {
      readStarted()
      await reading
      if (failure) return { ok: false, error: failure }
      return answer({ review: { ...base, at, projects: account === 'dev' ? [{ ...base.projects[0]!, rows }, ...base.projects.slice(1)] : [] } }, account)
    }
  } }), locale: 'en' })
  const refresh = () => view.press({ type: 'IconButton', label: 'Refresh' })
  const workspace = () => view.emit('workspace.changed', {
    context: { workspaceId: 'workspace', displayName: 'Workspace', branch: 'main', terminals: [] }
  })
  let release = () => {}
  try {
    const initial = filterRow()
    assert.ok(initial)
    await view.setVisible(false)
    for (const trigger of [() => view.setVisible(true), workspace, refresh]) {
      checking = new Promise<void>(resolve => { release = resolve })
      const started = new Promise<void>(resolve => { checkStarted = resolve })
      const pending = trigger()
      await started
      assert.equal(filterRow(), initial)
      assert.equal(view.find({ type: 'Skeleton' }), null)
      assert.equal(view.find({ type: 'Callout' }), null)
      release()
      await pending
      assert.equal(filterRow(), initial)
    }

    at = Date.now() - 301_000
    await refresh()
    reading = new Promise<void>(resolve => { release = resolve })
    const started = new Promise<void>(resolve => { readStarted = resolve })
    const pending = workspace()
    await started
    assert.equal(filterRow(), initial)
    assert.equal(view.find({ type: 'Callout' }), null)
    failure = 'GitHub is unavailable'
    release()
    await pending
    assert.equal(filterRow(), initial)
    assert.ok(view.find({ type: 'Callout', text: /Showing the previous list/ }))

    failure = ''
    at = Date.now() + 1
    const old = view.findAll({ type: 'ListItem' })
    rows = [{ ...rows[0]!, title: 'Updated upload title' }, { ...rows[1]!, number: 900, title: 'New pull request' }]
    await refresh()
    const updated = view.findAll({ type: 'ListItem' })
    assert.equal(updated[0]?.key, old[0]?.key)
    assert.ok(view.find({ type: 'ListItem', text: /Updated upload title/ }))
    assert.ok(view.find({ type: 'ListItem', text: /New pull request/ }))
    assert.equal(view.find({ type: 'ListItem', text: /Move checkout totals/ }), null)
    assert.deepEqual(updated.slice(2), old.slice(2))

    const after = filterRow()
    at += 1000
    await refresh()
    assert.equal(filterRow(), after)
    assert.ok(view.findAll({ type: 'RelativeTime' }).some(time => time.props.at === at))

    await view.setVisible(false)
    account = 'another'
    rows = []
    await view.setVisible(true)
    assert.equal(view.find({ type: 'ListItem' }), null)
    assert.equal(view.find(button(/^Review requested 4/)), null)
  } finally {
    release()
    await view.unmount()
  }
})

test('a workspace event cannot replace manual refresh with a fresh cache hit', async () => {
  let release!: () => void
  let start!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const started = new Promise<void>(resolve => { start = resolve })
  let reads = 0
  let checks = 0
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.account': async () => {
      if (++checks === 2) { start(); await wait }
      return { ok: true, value: 'dev' }
    },
    'prs.read': input => { reads++; return listRequests['prs.read'](input) }
  } }), locale: 'en' })
  try {
    const refresh = view.press({ type: 'IconButton', label: 'Refresh' })
    await started
    const changed = view.emit('workspace.changed', {
      context: { workspaceId: 'other', displayName: 'Other', branch: 'main', terminals: [] }
    })
    release()
    await Promise.all([refresh, changed])
    assert.equal(reads, 2)
  } finally {
    release()
    await view.unmount()
  }
})

test('two filter changes during a manual read ignore its late result', async () => {
  let release!: () => void
  let start!: () => void
  let mineStarted!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const started = new Promise<void>(resolve => { start = resolve })
  const mine = new Promise<void>(resolve => { mineStarted = resolve })
  let delayed = false
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': async input => {
      if (asked(input.filters) === 'review' && delayed) {
        delayed = false
        start()
        await wait
        return answer({ review: { ...samples.review, projects: [] } })
      }
      if (asked(input.filters) === 'mine') mineStarted()
      return listRequests['prs.read'](input)
    }
  } }), locale: 'en' })
  try {
    const original = filterRow()
    delayed = true
    const click = view.press({ type: 'IconButton', label: 'Refresh' })
    await started
    assert.equal(filterRow(), original)
    assert.equal(view.find({ type: 'Skeleton' }), null)
    assert.equal(view.find({ type: 'Callout' }), null)
    const toMine = choose(view, 'mine')
    await mine
    const toReview = choose(view, 'review')
    release()
    await Promise.all([click, toMine, toReview])
    assert.ok(view.find(button(/^Review requested 4/)))
    assert.ok(view.find({ type: 'ListItem', text: /Retry only failed uploads/ }))
  } finally {
    release()
    await view.unmount()
  }
})

test('cold open groups have non-interactive PR rows and one loading label, while all PRs have headings only', async () => {
  for (const [scenario, rows] of [[scenarios.loadingReview, 4], [scenarios.loadingMine, 4], [scenarios.loadingAll, 0]] as const) {
    const view = await mount(sidebar, { host: mockHost(scenario), locale: 'en' })
    try {
      assert.equal(view.findAll({ type: 'Skeleton', label: 'Reading pull requests…' }).length, 1)
      const items = view.findAll({ type: 'ListItem' })
      assert.equal(items.length, rows)
      for (const item of items) {
        assert.equal(item.props.onPress, undefined)
        assert.ok(view.findAll({ type: 'Box' }).some(box =>
          box.path.startsWith(item.path + '/') && box.props.width === 16 && box.props.height === 16))
        assert.equal(view.findAll({ type: 'Row' }).filter(row => row.path.startsWith(item.path + '/')).length, 3)
      }
      assert.deepEqual([...view.errors, ...view.warnings], [])
    } finally {
      await view.unmount()
    }
  }
})

test('the first draw shows loading rows while the worker is still starting, then cached rows before account verification', async () => {
  let releaseCache!: () => void
  let releaseAccount!: () => void
  let checking!: () => void
  let painted!: () => void
  let paintedCache!: () => void
  const cacheWait = new Promise<void>(resolve => { releaseCache = resolve })
  const accountWait = new Promise<void>(resolve => { releaseAccount = resolve })
  const started = new Promise<void>(resolve => { checking = resolve })
  const firstPaint = new Promise<void>(resolve => { painted = resolve })
  const firstCachedPaint = new Promise<void>(resolve => { paintedCache = resolve })
  const frames: string[] = []
  let elapsed = 0
  const start = performance.now()
  const mounting = mount({
    ...sidebar,
    default: () => {
      const frame = sidebar.default()
      const rendered = JSON.stringify(frame)
      if (!elapsed && rendered.includes('Retry only failed uploads')) {
        elapsed = performance.now() - start
        paintedCache()
      }
      frames.push(rendered)
      painted()
      return frame
    }
  }, { host: mockHost({ requests: {
    ...listRequests,
    'prs.cache': async ({ slot }) => {
      await cacheWait
      return slot === 0 ? { account: 'dev', key: keys.review, page: samples.review, offset: 0 } : {}
    },
    'prs.account': async () => { checking(); await accountWait; return { ok: true, value: 'dev' } }
  } }), locale: 'en' })
  try {
    await firstPaint
    assert.match(frames[0]!, /Reading pull requests/)
    assert.ok(frames.every(frame => !/EmptyState|Retry only failed uploads/.test(frame)))
    releaseCache()
    await started
    await firstCachedPaint
    assert.ok(frames.some(frame => frame.includes('Retry only failed uploads')))
    const cached = frames.findIndex(frame => frame.includes('Retry only failed uploads'))
    assert.ok(frames.slice(cached).every(frame => !/Reading pull requests/.test(frame)))
    assert.ok(frames.every(frame => !/EmptyState/.test(frame)))
    console.log(`Seeded sidebar cache paint: ${elapsed.toFixed(1)} ms (account check still pending)`)
  } finally {
    releaseCache()
    releaseAccount()
    await (await mounting).unmount()
  }
})

test('the first draw does not wait for the saved folds, which still apply when the list appears', async () => {
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const { firstFrame, frames, mounting } = mountPending(mockHost({
    requests: listRequests,
    results: { 'storage.get': async () => { await wait; return { value: { 'example/web-app': true } } } }
  }))
  try {
    assert.match(await firstFrame, /Reading pull requests/)
    release()
    const view = await mounting
    assert.ok(frames.every(frame => !frame.includes('Retry only failed uploads')))
    assert.ok(view.find({ type: 'ListItem', text: /Handle expired payment methods/ }))
  } finally {
    release()
    await (await mounting).unmount()
  }
})

test('a press or a search before the saved choices arrive wins, and the untouched one is restored', async () => {
  for (const slow of ['storage', 'worker'] as const) {
    for (const act of ['press', 'search'] as const) {
      const { wait, open } = gate()
      let kept: PrView | undefined
      const saved = filtersOn('mine', 'wip')
      const host = mockHost({
        storage: { 'prs.filters': saved },
        requests: {
          ...listRequests,
          'prs.cache': async ({ slot, view }) => {
            if (view) { kept = view; return {} }
            if (slow === 'worker') await wait
            return slot !== undefined ? {} : { view: { search: 'old', offsets: {}, groups: {} } }
          }
        },
        ...(slow === 'storage' && { results: { 'storage.get': async ({ key }: { key: string }) => { await wait; return { value: host.data().storage[key] ?? null } } } })
      })
      const { firstFrame, frames, mounting, change } = mountPending(host, { 'prs.lastFilters': saved })
      try {
        await firstFrame
        if (act === 'press') pressNow(/^Hide work/)
        else change('Input', 'billing')
        assert.match(frames.at(-1)!, /Reading pull requests/)
        open()
        const view = await mounting
        assert.deepEqual(buttonsIn(now()).map(([, on]) => on), [false, true, false, act === 'search'])
        assert.equal(view.valueOf({ type: 'Input' }), act === 'press' ? 'old' : 'billing')
        assert.equal(kept?.search, act === 'press' ? 'old' : 'billing')
      } finally {
        open()
        await (await mounting).unmount()
      }
    }
  }
})

for (const code of ['rate_limited', 'unavailable']) test(`a fold made while the saved folds cannot be read (${code}) never replaces them`, async () => {
  const saved = { 'example/web-app': true }
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: listRequests, storage: { 'prs.folded': saved } })
  let refusing = true
  host.respond('storage.get', ({ key }: { key: string }) => {
    if (refusing && key === 'prs.folded') throw Object.assign(new Error('not read'), { code })
    return { value: host.data().storage[key] ?? null }
  })
  const { mounting } = mountPending(host)
  const view = await mounting
  try {
    await view.toggle({ type: 'Collapsible', label: /billing/ })
    await view.settled()
    assert.deepEqual(host.data().storage['prs.folded'], saved)
    refusing = false
    await view.toggle({ type: 'Collapsible', label: /billing/ })
    await view.settled()
    assert.deepEqual(host.data().storage['prs.folded'], { 'example/web-app': true, 'example/billing': false })
    assert.equal(view.valueOf({ type: 'Collapsible', label: /web-app/ }), false)
  } finally {
    await view.unmount()
  }
})

test('folds changed in another window are kept, and a fold made during the re-read is not undone', async () => {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: listRequests })
  let write!: (folds: Record<string, boolean>) => Promise<void>
  const otherWindow = await mountWorker({ default: orca => { write = folds => orca.storage.set('prs.folded', folds) } }, { host })
  const { mounting, change } = mountPending(host)
  const view = await mounting
  const webApp = { type: 'ListItem', text: /Retry only failed uploads/ }
  let release = () => {}
  try {
    await write({ 'example/web-app': true })
    await view.settled()
    assert.equal(view.find(webApp), null)
    await view.toggle({ type: 'Collapsible', label: /billing/ })
    assert.deepEqual(host.data().storage['prs.folded'], { 'example/web-app': true, 'example/billing': true })

    const wait = new Promise<void>(resolve => { release = resolve })
    let started!: () => void
    const reading = new Promise<void>(resolve => { started = resolve })
    let pressed = false
    host.respond('storage.get', async () => {
      // A re-read after the press fails, so it cannot repair a lost fold.
      if (pressed) throw new Error('storage unavailable')
      const value = host.data().storage['prs.folded']
      started()
      await wait
      return { value }
    })
    const written = write({ 'example/billing': true })
    await reading
    pressed = true
    change('Collapsible', true, 'billing')
    release()
    await written
    await view.settled()
    assert.equal(view.valueOf({ type: 'Collapsible', label: /billing/ }), true)
  } finally {
    release()
    await view.unmount()
    await otherWindow.deactivate()
  }
})

test('review events during a manual read coalesce into one follow-up read', async () => {
  let release!: () => void
  let started!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const pending = new Promise<void>(resolve => { started = resolve })
  let reads = 0
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': async input => {
      const turn = ++reads
      if (turn === 2) { started(); await wait }
      const response = listRequests['prs.read'](input)
      const page = response.value.list[keys.review]
      if (turn !== 3 || !page) return response
      return answer({ review: { ...page, projects: page.projects.map(project => ({
        ...project, rows: project.rows.map(pr => ({ ...pr, title: 'Updated after review' }))
      })) } })
    }
  } }), locale: 'en' })
  try {
    const refresh = view.press({ type: 'IconButton', label: 'Refresh' })
    await pending
    const first = view.post('prs.reviewed', { account: 'dev', key: 'example/web-app' })
    const second = view.post('prs.reviewed', { account: 'dev', key: 'example/web-app' })
    assert.equal(reads, 2)
    release()
    await Promise.all([refresh, first, second])
    assert.equal(reads, 3)
    assert.ok(view.find({ type: 'ListItem', text: /Updated after review/ }))
  } finally {
    release()
    await view.unmount()
  }
})

test('a stale partial reply waits for the next automatic refresh without looping', async () => {
  let reads = 0
  let failing = true
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': input => {
      const response = listRequests['prs.read'](input)
      const page = response.value.list[keys.review]
      // Bound the fixture if a regression causes a retry loop.
      if (!page || !failing || ++reads > 3) return response
      return answer({ review: { ...page, stale: true, projects: page.projects.map((project, i) =>
        i === 0 ? { ...project, error: 'Remote unavailable' } : project) } })
    }
  } }), locale: 'en' })
  try {
    assert.equal(reads, 1)
    await view.setVisible(false)
    await view.setVisible(true)
    assert.equal(reads, 2)
    assert.ok(view.find({ type: 'Callout', text: /Remote unavailable/ }))
    failing = false
    await view.setVisible(false)
    await view.setVisible(true)
    assert.equal(view.find({ type: 'Callout', text: /Remote unavailable/ }), null)
  } finally {
    await view.unmount()
  }
})

const checkbox = (label: string) => ({ type: 'Checkbox', label })
const unrequested = { type: 'ListItem', text: /Show upload progress/ }
const retryRow = { type: 'ListItem', text: /Retry only failed uploads/ }
const numbered = (n: number) => ({ type: 'ListItem', text: new RegExp(`Rework payment step ${n}`) })
const funnel = { type: 'IconButton', label: 'Filters' }
/** Each button above a drawn list: its text, and whether it looks on by shape and by icon. */
const buttonsIn = (node: unknown) => nodes(nodes(node, 'Row').find(row => nodes(row, 'IconButton').some(({ props }) => props.icon === 'filter')), 'Button')
  .filter(({ props }) => props.variant !== 'ghost')
  .map(({ props }) => [props.children, props.variant === 'solid' && props.icon === 'check'])
/** Presses a button while an answer is pending: the kit's own press would wait for it. */
const pressNow = (text: RegExp) => (nodes(now(), 'Button').find(({ props }) => text.test(String(props.children)))!.props.onPress as () => void)()
/** A host that notes which lists GitHub is asked for. */
function countedHost(options: Parameters<typeof mockHost>[0] = {}) {
  const reads: string[] = []
  const host = mockHost({ ...options, requests: {
    ...listRequests,
    'prs.read': input => { reads.push(asked(input.filters)); return listRequests['prs.read'](input) },
    ...options.requests
  } })
  return { host, reads }
}

test('a press turns a filter on or off, which shows without colour, and the choice is remembered', async () => {
  const { host, reads } = countedHost()
  let view = await mount(sidebar, { host, locale: 'en' })
  const first = (n: number) => view.findAll({ type: 'ListItem' }).slice(0, n).map(row => /#(\d+)/.exec(row.text)?.[1])
  try {
    assert.deepEqual(buttonsIn(now()), [['Review requested 4', true], ['Mine 0', false], ['Hide work in progress', true]])
    const hint = () => String(nodes(now(), 'Button')[2]!.props.tooltip)
    const before = hint()
    assert.equal(view.find(numbered(330)), null)
    await view.press(button(/^Hide work/))
    assert.deepEqual(buttonsIn(now()), [['Review requested 6', true], ['Mine 0', false], ['Hide work in progress', false]])
    // Only the part that says on or off changes.
    assert.notEqual(hint(), before)
    assert.equal(hint().split(' · ')[1], before.split(' · ')[1])
    assert.deepEqual(first(4), ['330', '318', '331', '311'])
    await view.press(funnel)
    await view.toggle(checkbox('Not approved yet'))
    assert.deepEqual(first(6), ['332', '325', '330', '318', '331', '311'])
    await view.unmount()

    view = await mount(sidebar, { host, locale: 'en' })
    assert.deepEqual(buttonsIn(now()), [['Review requested 6', true], ['Mine 0', false], ['Hide work in progress', false]])
    assert.ok(view.find(unrequested))
    assert.deepEqual(reads, ['review', 'reviewAll', 'needsReviewAll', 'needsReviewAll'])
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    await view.unmount()
  }
})

test('the open list has every filter with its count, turns them on and off, and its star puts one above the list or takes it away', async () => {
  const { host, reads } = countedHost()
  const view = await mount(sidebar, { host, locale: 'en' })
  const names = () => view.findAll({ type: 'Checkbox' }).map(({ props }) => [props.label, props.checked])
  const texts = () => nodes(now(), 'Text').slice(0, 5).map(({ props }) => props.children)
  try {
    assert.deepEqual(names(), [])
    await view.press(funnel)
    assert.deepEqual(names(), [['Review requested', true], ['Mine', false], ['Not approved yet', false], ['Hide work in progress', true]])
    assert.deepEqual(texts(), ['PRs to show · matching any of these', '4', '0', '1', 'More conditions'])
    await view.toggle(checkbox('Not approved yet'))
    assert.ok(view.find(unrequested))
    // Nothing on in the first group: every open PR, still without the labelled ones.
    await view.toggle(checkbox('Not approved yet'))
    await view.toggle(checkbox('Review requested'))
    assert.equal(texts()[0], 'PRs to show · none is on, so all open PRs')
    assert.equal(view.find({ type: 'ListItem' }), null)
    assert.equal(view.findAll({ type: 'Collapsible' }).length, 3)
    assert.deepEqual(reads, ['review', 'needsReview', 'review', 'all'])

    await view.press({ type: 'IconButton', label: 'Pin Not approved yet above the list' })
    await view.press({ type: 'IconButton', label: 'Unpin Mine' })
    assert.deepEqual(buttonsIn(now()), [['Review requested 4', false], ['Not approved yet 1', false], ['Hide work in progress', true]])
    assert.deepEqual(names(), [['Review requested', false], ['Mine', false], ['Not approved yet', false], ['Hide work in progress', true]])
    assert.equal(reads.length, 4)
    assert.deepEqual((host.data().storage['prs.filters'] as { id: string; kept: boolean }[]).map(({ id, kept }) => [id, kept]),
      [['requested', true], ['mine', false], ['unapproved', true], ['wip', true]])
    await view.press(funnel)
    assert.deepEqual(names(), [])
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    await view.unmount()
  }
})

test('a long name is cut on its button only, and its star and pencil keep their place', async () => {
  const long = '아주 긴 이름의 필터가 좁은 사이드바에서 어떻게 보이는지 확인하는 예시다' // i18n-exempt: seeded filter
  const own = { group: 'show', on: false, kept: true, description: 'PRs', terms: [{ field: 'author', values: ['mina'] }] }
  const filters = [{ ...own, id: 'own-1', name: long }, { ...own, id: 'own-2', name: 'Exactly twenty-four long' }]
  const { host } = countedHost({ storage: { 'prs.filters': filters } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    const shown = nodes(now(), 'Button').slice(0, 2).map(({ props }) => [String(props.children).replace(/ \d+$/, ''), props.tooltip])
    assert.deepEqual(shown, [['아주 긴 이름의 필터가…', `${long} · Off · PRs`], ['Exactly twenty-four long', 'Off · PRs']]) // i18n-exempt: seeded filter
    await view.press(funnel)
    const row = nodes(now(), 'Row').find(row => nodes(row, 'Checkbox').length)!
    const [name, buttons] = nodes(row, 'Box')
    assert.deepEqual([nodes(name, 'Checkbox')[0]!.props.label, name!.props.grow], [long, true])
    assert.deepEqual([nodes(buttons, 'IconButton').length, buttons!.props.shrink], [2, false])
  } finally {
    await view.unmount()
  }
})

const pencil = (name: string) => ({ type: 'IconButton', label: `Edit ${name}` })
const field = (label: RegExp) => ({ type: 'Input', label })
const savedWords = (host: MockHost) => (host.data().storage['prs.filters'] as { id: string; name?: string; description?: string }[]).map(({ id, name, description }) => [id, name, description])

test('the pencil changes the name and description of a filter without a new read, and Cancel changes nothing', async () => {
  const { host, reads } = countedHost()
  let view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    await view.press(pencil('Hide work in progress'))
    assert.equal(view.find({ type: 'Checkbox' }), null)
    assert.ok(view.find(retryRow))
    assert.equal(view.valueOf(field(/^Name$/)), 'Hide work in progress')
    assert.equal(view.valueOf(field(/^Description/)), 'Hides PRs labeled WIP, DMG')
    assert.ok(view.find({ type: 'Text', text: 'It has none of these labels: WIP, DMG' }))
    await view.type(field(/^Name$/), 'Something else', { replace: true })
    await view.press(button(/^Cancel$/))
    assert.equal(view.findAll({ type: 'Checkbox' }).length, 4)
    assert.deepEqual(savedWords(host).at(-1), ['wip', undefined, undefined])

    await view.press(pencil('Hide work in progress'))
    await view.type(field(/^Name$/), '  ', { replace: true })
    assert.equal(view.find(button(/^Save$/))?.disabled, true)
    await view.type(field(/^Name$/), ' Ready only ', { replace: true })
    await view.type(field(/^Description/), 'Leaves out what is not ready', { replace: true })
    assert.deepEqual(buttonsIn(now()).at(-1), ['Hide work in progress', true])
    await view.press(button(/^Save$/))
    assert.deepEqual(buttonsIn(now()).at(-1), ['Ready only', true])
    assert.deepEqual(savedWords(host), [['requested', undefined, undefined], ['mine', undefined, undefined], ['unapproved', undefined, undefined], ['wip', 'Ready only', 'Leaves out what is not ready']])
    assert.deepEqual(reads, ['review'])
    await view.unmount()

    view = await mount(sidebar, { host, locale: 'ko' })
    assert.equal(nodes(now(), 'Button')[2]!.props.tooltip, '켜짐 · Leaves out what is not ready')
    // Only the words the person changed stay out of the language's own.
    assert.deepEqual(buttonsIn(now()).map(([text]) => text), ['리뷰 요청 4', '내 PR 0', 'Ready only'])
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    await view.unmount()
  }
})

test('the words of a built-in filter are not saved as the person\'s own, and an emptied description brings them back', async () => {
  const { host } = countedHost({ storage: { 'prs.filters': filtersOn('requested', 'wip').map(filter => ({ ...filter, ...(filter.id === 'mine' && { name: 'Ours', description: 'Old words' }) })) } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    await view.press(pencil('Ours'))
    assert.equal(view.find(field(/^Description/))?.props.placeholder, 'PRs you opened')
    await view.type(field(/^Name$/), 'Mine', { replace: true })
    await view.type(field(/^Description/), '', { replace: true })
    await view.press(button(/^Save$/))
    assert.deepEqual(savedWords(host)[1], ['mine', undefined, undefined])
    assert.equal(nodes(now(), 'Button')[1]!.props.tooltip, 'Off · PRs you opened')
  } finally {
    await view.unmount()
  }
})

test('the form tells the real condition of each built-in filter', async () => {
  const view = await mount(sidebar, { host: countedHost().host, locale: 'en' })
  try {
    await view.press(funnel)
    for (const [name, lines] of [
      ['Review requested', ["Your review or your team's was requested"]],
      ['Mine', ['You opened it']],
      ['Not approved yet', ['Someone else opened it', 'It is not a draft', 'Its review state is none of: Approved']]
    ] as const) {
      await view.press(pencil(name))
      const texts = nodes(now(), 'Text').map(({ props }) => props.children)
      const from = texts.indexOf('Conditions') + 1
      assert.deepEqual(texts.slice(from, from + lines.length), [...lines])
      await view.press(button(/^Cancel$/))
    }
  } finally {
    await view.unmount()
  }
})

test('a deleted filter leaves at once with its effect, and Undo puts it back in its place beside later changes', async () => {
  const { host, reads } = countedHost()
  let view = await mount(sidebar, { host, locale: 'en' })
  const ids = () => (host.data().storage['prs.filters'] as { id: string; on: boolean }[]).map(({ id, on }) => `${id}${on ? ' on' : ''}`)
  try {
    await view.press(funnel)
    await view.press(pencil('Review requested'))
    await view.press(button(/^Delete filter$/))
    assert.deepEqual(ids(), ['mine', 'unapproved', 'wip on'])
    assert.deepEqual(buttonsIn(now()), [['Mine 0', false], ['Hide work in progress', true]])
    assert.ok(view.find({ type: 'Text', text: '“Review requested” deleted' }))
    await view.press(button(/^Hide work/))
    await view.press(button(/^Undo$/))
    assert.deepEqual(ids(), ['requested on', 'mine', 'unapproved', 'wip'])
    assert.equal(view.find(button(/^Undo$/)), null)
    assert.deepEqual(reads, ['review', 'all', 'everything', 'reviewAll'])

    for (const name of ['Review requested', 'Mine', 'Not approved yet', 'Hide work in progress']) {
      await view.press(pencil(name))
      await view.press(button(/^Delete filter$/))
    }
    assert.ok(view.find({ type: 'Text', text: 'No filters left, so every open PR shows' }))
    await view.unmount()
    // Deleted ones do not come back by themselves.
    view = await mount(sidebar, { host, locale: 'en' })
    assert.deepEqual(buttonsIn(now()), [])
    assert.equal(view.findAll({ type: 'Collapsible' }).length, 3)
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    await view.unmount()
  }
})

test('a filter that was off has its count again after Undo, also when the others were counted meanwhile', async () => {
  const { host } = countedHost()
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    await view.press(pencil('Mine'))
    await view.press(button(/^Delete filter$/))
    await view.press(button(/^Hide work/))
    await view.press(button(/^Undo$/))
    assert.deepEqual(buttonsIn(now()), [['Review requested 6', true], ['Mine 0', false], ['Hide work in progress', false]])
  } finally {
    await view.unmount()
  }
})

test('a filter deleted in another window while it is edited here closes the form, and saving changes only its words', async () => {
  const { host } = countedHost()
  const view = await mount(sidebar, { host, locale: 'en' })
  const outside = async (value: ReturnType<typeof filtersOn>) => { await storage.set('prs.filters', value); await view.settled() }
  try {
    await view.press(funnel)
    await view.press(pencil('Mine'))
    await view.type(field(/^Name$/), 'Ours', { replace: true })
    await outside(filtersOn('mine'))
    assert.equal(view.valueOf(field(/^Name$/)), 'Ours')
    await view.press(button(/^Save$/))
    assert.deepEqual(host.data().storage['prs.filters'], filtersOn('mine').map(filter => filter.id === 'mine' ? { ...filter, name: 'Ours' } : filter))
    // Words changed there stay, but for the field typed in here.
    const named = (words: { name?: string; description?: string }) => filtersOn('mine').map(filter => filter.id === 'mine' ? { ...filter, ...words } : filter)
    await view.press(pencil('Ours'))
    await outside(named({ name: 'Own' }))
    await view.type(field(/^Description/), 'What I opened', { replace: true })
    await view.press(button(/^Save$/))
    assert.deepEqual(savedWords(host)[1], ['mine', 'Own', 'What I opened'])
    await view.press(pencil('Own'))
    await outside(named({ name: 'My own', description: 'Opened by me' }))
    await view.press(button(/^Save$/))
    assert.deepEqual(savedWords(host)[1], ['mine', 'My own', 'Opened by me'])

    await view.press(pencil('My own'))
    await outside(filtersOn('requested').filter(({ id }) => id !== 'mine'))
    assert.equal(view.find(field(/^Name$/)), null)
    assert.equal(view.findAll({ type: 'Checkbox' }).length, 3)
  } finally {
    await view.unmount()
  }
})

const box = field(/^Write what to add/)
const waitingFilter = { id: 'own-1', group: 'narrow' as const, on: true, kept: true, name: 'Over two days', description: 'Only PRs opened more than two days ago', terms: [{ field: 'created' as const, values: ['older 2 days'] }] }
const says = (text: string | RegExp) => ({ type: 'Text', text })

const examplesOf = (...sentences: string[]) => sentences.map(sentence => ({
  sentence, filters: [{ group: 'narrow' as const, terms: [{ field: 'title' as const, values: [sentence] }] }]
}))

/** Stands in for the worker's typing: the test posts each key, and a stop is answered as the worker does. */
function hintSteps() {
  const pending: { id: number; waits: number[]; step: number; reply: (whole: boolean) => void; fail: () => void }[] = []
  const stopped: number[] = []
  const requests = {
    'prs.hintStep': ({ id, waits }: { id: number; waits: number[] }) => {
      if (!waits.length) {
        stopped.push(id)
        const at = pending.findIndex(run => run.id === id)
        if (at >= 0) pending.splice(at, 1)[0]!.reply(false)
        return false
      }
      return new Promise<boolean>((resolve, reject) => {
        pending.push({ id, waits, step: 0, reply: resolve, fail: () => reject(new Error('Worker unavailable')) })
      })
    },
    'prs.hintRejected': null
  }
  const until = async (ready: () => boolean) => {
    const deadline = performance.now() + 1500
    while (!ready() && performance.now() < deadline) await new Promise<void>(resolve => setTimeout(resolve, 1))
    assert.ok(ready(), 'expected the hint state to change')
  }
  const hint = () => nodes(now(), 'Input').find(({ props }) => String(props.label).startsWith('Write what to add'))?.props.placeholder
  const change = (value: string) => (nodes(now(), 'Input').find(({ props }) =>
    String(props.label).startsWith('Write what to add'))!.props.onChange as (value: string) => void)(value)
  const open = (view: Awaited<ReturnType<typeof mount>>) => { void view.press(funnel) }
  /** The next step of the example being typed arrives, the last one as the answer. */
  const tick = async (view: Awaited<ReturnType<typeof mount>>, text: string, shown = hint) => {
    await until(() => pending.length > 0)
    const run = pending[0]!
    if (run.step === run.waits.length - 1) pending.shift()!.reply(true)
    else void view.post('prs.hintStep', { id: run.id, step: run.step++ })
    await until(() => shown() === text)
  }
  const finish = () => pending.splice(0).forEach(step => step.reply(false))
  return { requests, pending, stopped, hint, change, open, tick, until, finish }
}

test('suggestions load on opening and are typed key by key, one request for each sentence', async () => {
  const steps = hintSteps()
  let calls = 0
  const { host } = countedHost({ requests: { ...steps.requests,
    'prs.suggest': () => { calls++; return examplesOf('검 X', 'Next') }
  } })
  const view = await mount(sidebar, { host, locale: 'ko' })
  const near = (waits: number[], least: number[]) => {
    assert.equal(waits.length, least.length)
    waits.forEach((wait, i) => assert.ok(wait >= least[i]! && wait <= least[i]! + 20, `${wait} for ${least[i]}`))
  }
  try {
    assert.equal(calls, 0)
    const list = nodes(now(), 'IconButton').find(({ props }) => props.label === '필터')!
    void view.press({ type: 'IconButton', label: String(list.props.label) })
    await steps.until(() => steps.pending.length > 0)
    const placeholder = () => nodes(now(), 'Input').at(-1)!.props.placeholder
    assert.equal(placeholder(), '무엇을 바꿀까요?')
    assert.equal(calls, 1)
    near(steps.pending[0]!.waits, [50, 50, 50, 50, 90])
    for (const text of ['ㄱ', '거', '검', '검 ', '검 X']) await steps.tick(view, text, placeholder)
    // The finished sentence rests before the next one is typed.
    await steps.until(() => steps.pending.length > 0)
    near(steps.pending[0]!.waits, [2800, 50, 50, 50])
    assert.equal(placeholder(), '검 X')
    await steps.tick(view, 'N', placeholder)
    // A step that Orca dropped is passed over, and the end of the request shows the whole sentence.
    steps.pending[0]!.step++
    await steps.tick(view, 'Nex', placeholder)
    steps.pending.shift()!.reply(true)
    await steps.until(() => placeholder() === 'Next')
    await steps.tick(view, 'ㄱ', placeholder)
    assert.equal(calls, 1)
  } finally { await view.unmount(); steps.finish() }
})

test('reduced motion shows whole suggestions, also when it is switched on while one is typed', async () => {
  const steps = hintSteps()
  const { host } = countedHost({ requests: { ...steps.requests, 'prs.suggest': examplesOf('Hide drafts', 'Show old PRs') } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const media = globalThis.matchMedia
  let less = false
  globalThis.matchMedia = (query => ({ matches: less && query === '(prefers-reduced-motion: reduce)' })) as typeof matchMedia
  try {
    steps.open(view)
    await steps.tick(view, 'H')
    less = true
    await steps.tick(view, 'Hide drafts')
    steps.pending.shift()!.reply(true)
    // From then on a sentence is one step.
    await steps.until(() => steps.pending.length > 0)
    assert.deepEqual(steps.pending[0]!.waits, [2800])
    await steps.tick(view, 'Show old PRs')
  } finally {
    globalThis.matchMedia = media
    await view.unmount()
    steps.finish()
  }
})

test('the agent gets counts of the loaded rows, and is asked again only when a count starts or ends', async () => {
  const steps = hintSteps()
  const project = samples.review.projects[0]!
  const asked: unknown[] = []
  const day = 86_400_000
  let failing = 2
  const { host } = countedHost({
    storage: { 'prs.filters': filtersOn('requested', 'wip') },
    requests: { ...steps.requests,
      'prs.read': () => {
        const rows = [
          ...Array.from({ length: 3 }, () => ({ review: 'draft' as const })),
          ...Array.from({ length: failing }, () => ({ checks: 'failed' as const, review: 'changes' as const, updated: Date.now() - 8 * day })),
          { review: 'approved' as const, author: 'renovate[bot]' }, { review: 'required' as const },
          { state: 'merged' as const, ended: Date.now() - day, updated: Date.now() - 9 * day }
        ].map((row, i) => ({ number: i + 1, title: 'private-title', author: 'private-user', updated: Date.now(), ...row }))
        return answer({ review: { ...samples.review, projects: [{ ...project, rows, count: rows.length }] } })
      },
      'prs.suggest': input => { asked.push(input.facts); return examplesOf('Next') }
    }
  })
  const view = await mount(sidebar, { host, locale: 'en' })
  const reopen = async (count: number) => {
    steps.open(view)
    steps.finish()
    failing = count
    await view.press({ type: 'IconButton', label: 'Refresh' })
    steps.open(view)
    await steps.tick(view, 'N')
  }
  try {
    steps.open(view)
    await steps.tick(view, 'N')
    assert.deepEqual(asked, [{ complete: true, shown: 8, drafts: 3, failing: 2, changesRequested: 2, approved: 1, reviewRequired: 1, waiting: 2, merged: 1, bots: 1, label: 0 }])
    await reopen(4)
    assert.equal(asked.length, 1)
    await reopen(0)
    assert.equal(asked.length, 2)
  } finally { await view.unmount(); steps.finish() }
})

test('typing, hiding, folding and unloading each tell the worker at once to stop', async () => {
  const steps = hintSteps()
  const reply = gate()
  const { host } = countedHost({ requests: { ...steps.requests, 'prs.suggest': examplesOf('Next'),
    'prs.ask': async () => { await reply.wait; return { ok: true, value: { refusal: 'Try again' } } }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  let mounted = true
  const running = async () => { await steps.until(() => steps.pending.length > 0); return steps.pending[0]!.id }
  try {
    steps.open(view)
    await steps.tick(view, 'N')
    const typed = await running()
    steps.change('Please filter')
    await steps.until(() => steps.stopped.at(-1) === typed)
    // A key that was already on its way changes nothing, and none is asked for while the agent works.
    void view.post('prs.hintStep', { id: typed, step: 2 })
    pressNow(/^Send$/)
    steps.change('')
    await turn()
    assert.equal(steps.pending.length, 0)
    assert.equal(steps.hint(), 'N')
    reply.open()
    const hidden = await running()
    void view.setVisible(false)
    await steps.until(() => steps.stopped.at(-1) === hidden)
    void view.setVisible(true)
    const folded = await running()
    steps.open(view)
    await steps.until(() => steps.stopped.at(-1) === folded)
    steps.open(view)
    const unloaded = await running()
    await view.unmount()
    mounted = false
    assert.deepEqual(steps.stopped, [typed, hidden, folded, unloaded])
  } finally {
    reply.open()
    if (mounted) await view.unmount()
    steps.finish()
  }
})

test('an example stays whole while another window types, and goes on after a worker failure', async () => {
  const steps = hintSteps()
  const { host } = countedHost({ requests: { ...steps.requests, 'prs.suggest': examplesOf('Next', 'Other') } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    steps.open(view)
    await steps.tick(view, 'N')
    steps.pending.shift()!.fail()
    await turn()
    void view.rerender()
    // What is already typed stays: the rest follows.
    await steps.until(() => steps.pending.length > 0)
    assert.equal(steps.pending[0]!.waits.length, 3)
    await steps.tick(view, 'Ne')
    steps.pending.shift()!.reply(false)
    await steps.until(() => steps.hint() === 'Next')
    void view.rerender()
    await turn()
    assert.equal(steps.pending.length, 0)
    steps.open(view)
    steps.open(view)
    await steps.tick(view, 'N')
  } finally { await view.unmount(); steps.finish() }
})

test('the agent is told that every PR was counted only when no other page, limit or project is missing', async () => {
  const project = samples.review.projects[0]!
  const page = { ...samples.review, projects: [{ ...project, rows: [project.rows[0]!], count: 1 }] }
  for (const [name, list, complete] of [
    ['all', page, true], ['limit', { ...page, warning: 'Only the first 1,000' }, false], ['second page', page, false]
  ] as [string, typeof page, boolean][]) {
    let told: boolean | undefined
    const { host } = countedHost({ storage: { 'prs.filters': filtersOn('requested', 'wip') }, requests: {
      'prs.cache': ({ slot }) => name === 'second page' && slot === 0 ? { account: 'dev', key: keys.review, page, offset: 50 } : {},
      'prs.read': answer({ review: list }),
      'prs.suggest': input => { told = input.facts.complete; return null }
    } })
    const view = await mount(sidebar, { host, locale: 'en' })
    try {
      await view.press(funnel)
      assert.equal(told, complete, name)
    } finally { await view.unmount() }
  }
})

test('a failed suggestion leaves the original placeholder across reopening', async () => {
  let calls = 0
  const { host } = countedHost({ requests: { 'prs.suggest': () => { calls++; throw Error('offline') } } })
  const view = await mount(sidebar, { host, locale: 'en' })
  let time = 1000
  const clock = mock.method(Date, 'now', () => time)
  try {
    for (let i = 0; i < 2; i++) {
      await view.press(funnel)
      assert.equal(view.find(box)?.props.placeholder, 'What to change?')
      await view.press(funnel)
    }
    assert.equal(calls, 1)
    time = 30 * 60_000 + 1001
    await view.press(funnel)
    assert.equal(calls, 2)
  } finally { clock.mock.restore(); await view.unmount() }
})

test('a successful request drops its example and filter changes keep the remaining ones', async () => {
  const steps = hintSteps()
  let calls = 0
  const example = { sentence: 'Only drafts', filters: [{ group: 'narrow' as const, terms: [{ field: 'draft' as const, values: ['true'] }] }] }
  const { host } = countedHost({ requests: { ...steps.requests,
    'prs.suggest': () => { calls++; return [example, ...examplesOf('Other PRs')] },
    'prs.ask': { ok: true, value: { changes: [{
      id: 'own-drafts', filter: { ...example.filters[0]!, id: 'own-drafts', name: 'Drafts', on: true, kept: true }
    }] } }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    steps.open(view)
    await steps.tick(view, 'O')
    steps.change('Only drafts')
    pressNow(/^Send$/)
    await steps.until(() => steps.hint() === 'What to change?')
    await steps.tick(view, 'O')
    void view.toggle(checkbox('Mine'))
    await steps.tick(view, 'Ot')
    assert.equal(calls, 1)
  } finally {
    await view.unmount()
    steps.finish()
  }
})

test('a pending example can finish across closing and hiding the list', async () => {
  const steps = hintSteps()
  const reply = gate()
  const started = gate()
  let calls = 0
  const { host } = countedHost({ requests: { ...steps.requests, 'prs.suggest': async () => {
    calls++
    started.open()
    await reply.wait
    return examplesOf('After waiting')
  } } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const Controller = AbortController
  let requested: AbortSignal | undefined
  globalThis.AbortController = class extends Controller {
    constructor() {
      super()
      if (new Error().stack?.includes('loadAskHints')) requested = this.signal
    }
  }
  const presses: Promise<void>[] = []
  const draw = async (open: boolean) => {
    presses.push(view.press(funnel))
    for (let attempt = 0; attempt < 100 && !!view.find(box) !== open; attempt++) await turn()
    assert.equal(!!view.find(box), open)
    await turn()
  }
  try {
    await draw(true)
    await started.wait
    assert.equal(calls, 1)
    assert.ok(requested)
    for (let i = 0; i < 5; i++) {
      await draw(false)
      await draw(true)
    }
    assert.equal(calls, 1)
    void view.setVisible(false)
    await turn()
    assert.equal(requested.aborted, false)
    reply.open()
    await Promise.all(presses)
    await view.settled()
    assert.equal(calls, 1)
    void view.setVisible(true)
    await steps.tick(view, 'A')
    assert.equal(calls, 1)
    void view.press(pencil('Mine'))
    await steps.until(() => !!view.find(button(/^Cancel$/)))
    steps.finish()
    pressNow(/^Cancel$/)
    await steps.until(() => steps.hint() === 'A')
  } finally {
    reply.open()
    await Promise.allSettled(presses)
    await view.unmount()
    steps.finish()
    globalThis.AbortController = Controller
  }
})

test('unloading aborts the outstanding example request', async () => {
  const started = gate()
  const reply = gate()
  const { host } = countedHost({ requests: { 'prs.suggest': async () => {
    started.open()
    await reply.wait
    return null
  } } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const Controller = AbortController
  let requested: AbortSignal | undefined
  globalThis.AbortController = class extends Controller {
    constructor() {
      super()
      if (new Error().stack?.includes('loadAskHints')) requested = this.signal
    }
  }
  try {
    void view.press(funnel)
    await started.wait
    assert.ok(requested)
    const unloading = view.unmount()
    await turn()
    assert.equal(requested.aborted, true)
    reply.open()
    await unloading
  } finally {
    reply.open()
    globalThis.AbortController = Controller
  }
})

test('opening with new loaded labels reuses the template and skips labels already in a filter', async () => {
  const steps = hintSteps()
  let calls = 0
  let label = 'docs'
  const project = samples.review.projects[0]!
  const saved = [...filtersOn('requested', 'wip'), {
    id: 'own-bug', name: 'Bug', group: 'narrow' as const, on: false, kept: false,
    terms: [{ field: 'label' as const, values: ['bug'] }]
  }]
  const { host } = countedHost({
    storage: { 'prs.filters': saved },
    requests: { ...steps.requests,
      'prs.read': () => {
        const rows = Array.from({ length: 4 }, (_, i) => ({
          ...project.rows[0]!, number: i + 1,
          labels: [{ name: 'bug', color: '123456' }, ...(i < 2 ? [{ name: label, color: '123456' }] : [])]
        }))
        return answer({ review: { ...samples.review, projects: [{ ...project, rows, count: 8 }] } })
      },
      'prs.suggest': () => { calls++; return [{ sentence: '{label}', filters: [{
        group: 'narrow' as const, terms: [{ field: 'label' as const, values: ['{label}'] }]
      }] }] }
    }
  })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    steps.open(view)
    await steps.tick(view, 'd')
    steps.open(view)
    steps.finish()
    label = 'feature'
    await view.press({ type: 'IconButton', label: 'Refresh' })
    steps.open(view)
    await steps.tick(view, 'f')
    assert.equal(calls, 1)
  } finally {
    await view.unmount()
    steps.finish()
  }
})

test('words add two selectable orders and Undo keeps the older one', async () => {
  const sorts: (string | undefined)[] = []
  const { host } = countedHost({ requests: {
    'prs.read': input => {
      sorts.push(input.sort)
      return sortedAnswer(input, [partProject('a/one', 1)])
    },
    'prs.ask': ({ text }) => {
      const first = text === 'Waiting longest first'
      const id = first ? 'order-waiting' : 'order-opened'
      return { ok: true, value: {
        changes: first ? [] : [{ id: 'wip', change: { on: false } }],
        order: { id, order: { id, name: first ? 'Waiting' : 'Opened', sort: first ? 'updated-asc' : 'created-asc' } }
      } }
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    await view.type(box, 'Waiting longest first')
    await view.press(button(/^Send$/))
    assert.equal(sortTrigger()?.key, 'order-waiting')
    assert.equal(sorts.at(-1), 'updated-asc')
    await view.type(box, 'Oldest opened; include work in progress')
    await view.press(button(/^Send$/))
    assert.equal(sortTrigger()?.key, 'order-opened')
    assert.equal(sorts.at(-1), 'created-asc')
    assert.equal(view.find(button(/^Hide work/))?.props.variant, 'outline')
    await view.press(button(/^Undo$/))
    assert.equal(sortTrigger()?.key, 'order-waiting')
    assert.equal(view.find(button(/^Hide work/))?.props.variant, 'solid')
    await chooseSort(view, /^Recently updated$/)
    await chooseSort(view, /^Waiting$/)
    assert.equal(sortTrigger()?.key, 'order-waiting')
  } finally { view.unmount() }
})

test('words change several filters in one go while everything else works, and one Undo takes all of it back', async () => {
  const held = gate()
  const asks: { text: string; filters: { id: string; name?: string; description?: string }[] }[] = []
  const changes: PrFilterChange[] = [{ id: 'own-1', filter: waitingFilter }, { id: 'mine', gone: true }, { id: 'unapproved', change: { kept: false }, before: 'requested' }]
  const { host } = countedHost({ requests: { 'prs.ask': async input => { asks.push(input); await held.wait; return { ok: true, value: { changes } } } } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const ids = () => (host.data().storage['prs.filters'] as { id: string; on: boolean }[]).map(({ id, on }) => `${id}${on ? ' on' : ''}`)
  try {
    await view.press(funnel)
    assert.equal(nodes(now(), 'Button').find(({ props }) => props.children === 'Send')!.props.disabled, true)
    await view.type(box, 'Over two days, and drop mine')
    pressNow(/^Send$/)
    for (let i = 0; i < 5; i++) await turn()
    // The same button now cancels, and another filter can still be turned off.
    assert.ok(nodes(now(), 'Button').some(({ props }) => props.children === 'Cancel' && !props.disabled))
    pressNow(/^Hide work/)
    for (let i = 0; i < 20; i++) await turn()
    assert.equal(asks.length, 1)
    assert.deepEqual([asks[0]!.text, asks[0]!.filters[3]], ['Over two days, and drop mine', { ...filtersOn('wip')[3], name: 'Hide work in progress', description: 'Hides PRs labeled WIP, DMG', kept: true }])
    assert.ok(nodes(now(), 'Spinner').length)
    assert.equal(nodes(now(), 'Input')[1]!.props.value, 'Over two days, and drop mine')
    assert.ok(nodes(now(), 'ListItem').length > 2)

    held.open()
    await view.settled()
    assert.deepEqual(ids(), ['unapproved', 'requested on', 'wip', 'own-1 on'])
    assert.equal(view.valueOf(box), '')
    for (const line of ['Added “Over two days”, turned it on and pinned it above the list. Only PRs opened more than two days ago', '“Mine” deleted', 'Changed the order', 'PRs left: 4'])
      assert.ok(view.find(says(line)), line)
    await view.press(pencil('Over two days'))
    assert.ok(view.find(says('Opened longer ago than 2 days')))
    await view.press(button(/^Cancel$/))

    await view.press(button(/^Undo$/))
    assert.deepEqual(ids(), ['requested on', 'mine', 'unapproved', 'wip'])
    assert.equal(view.find(button(/^Undo$/)), null)
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    held.open()
    await view.unmount()
  }
})

test('Cancel ends the request in words, keeps the words, and its late answer changes nothing', async () => {
  const held = gate()
  const stopped: string[] = []
  const { host } = countedHost({ requests: {
    'prs.ask': async () => { await held.wait; return { ok: true, value: { changes: [{ id: 'mine', gone: true }] } } },
    'question.stop': ({ id }: { id: string }) => { stopped.push(id); return { ok: true } }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    await view.type(box, 'Drop mine')
    const before = JSON.stringify(host.data().storage['prs.filters'])
    pressNow(/^Send$/)
    for (let i = 0; i < 5; i++) await turn()
    pressNow(/^Cancel$/)
    for (let i = 0; i < 5; i++) await turn()
    assert.equal(stopped.length, 1)
    assert.ok(nodes(now(), 'Button').some(({ props }) => props.children === 'Send' && !props.disabled))
    held.open()
    await view.settled()
    assert.equal(view.valueOf(box), 'Drop mine')
    assert.equal(JSON.stringify(host.data().storage['prs.filters']), before)
  } finally {
    held.open()
    await view.unmount()
  }
})

test('a request that needs no change says so, and the Undo of the change before stays', async () => {
  const { host } = countedHost({ requests: { 'prs.ask': { ok: true, value: { changes: [{ id: 'requested', change: { on: true } }] } } } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    await view.press(pencil('Mine'))
    await view.press(button(/^Delete filter$/))
    await view.type(box, 'Turn on Review requested')
    await view.press(button(/^Send$/))
    assert.ok(view.find(says('Nothing had to change: the filters already do this.')))
    assert.equal(view.valueOf(box), 'Turn on Review requested')
    await view.press(button(/^Undo$/))
    assert.deepEqual(savedWords(host).map(([id]) => id), ['requested', 'mine', 'unapproved', 'wip'])
  } finally {
    await view.unmount()
  }
})

test("new conditions: the built-in words do not become the person's own, and 0 PRs left names a label to check", async () => {
  const label = [{ field: 'label' as const, values: ['hotfixx'] }]
  const { host } = countedHost({ requests: {
    'prs.ask': { ok: true, value: { changes: [{ id: 'wip', change: { description: 'Hides PRs labeled WIP, DMG', terms: label } }] } },
    'prs.read': ({ filters }) => asked(filters) === 'review' ? answer({ review: samples.review }) : answer({ [asked(filters)]: { ...samples.review, projects: [] } })
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    await view.type(box, 'Only hotfixx')
    await view.press(button(/^Send$/))
    assert.deepEqual((host.data().storage['prs.filters'] as unknown[])[3], { id: 'wip', group: 'narrow', on: true, kept: true, terms: label })
    assert.ok(view.find(says('PRs left: 0')))
    assert.ok(view.find(says(/^Check the spelling.*: hotfixx$/)))
  } finally {
    await view.unmount()
  }
})

test('a filter that asks for something else does not show the count of before, also when that arrives late', async () => {
  const counts: (() => void)[] = []
  let slow = false
  const { host } = countedHost({ requests: {
    'prs.ask': { ok: true, value: { changes: [{ id: 'mine', change: { terms: [{ field: 'mentions', values: ['@me'] }] } }] } },
    'prs.counts': async ({ lists }) => {
      if (slow) await new Promise<void>(resolve => { counts.push(resolve) })
      return { ok: true, value: lists.map(({ show }) => show[0]![0]!.field === 'mentions' ? 5 : 12) }
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const mine = () => buttonsIn(now())[1]![0]
  try {
    assert.equal(mine(), 'Mine 12')
    await view.press(funnel)
    await view.type(box, 'Mine should be PRs that mention me')
    slow = true
    // A count for the old conditions is under way when the new ones come.
    pressNow(/^Hide work/)
    await reading(counts, 1)
    pressNow(/^Send$/)
    for (let i = 0; i < 20; i++) await turn()
    assert.equal(mine(), 'Mine')
    counts[0]!()
    for (let i = 0; i < 20; i++) await turn()
    assert.equal(mine(), 'Mine')
    await reading(counts, 2)
    counts[1]!()
    await view.settled()
    assert.equal(mine(), 'Mine 5')
  } finally {
    slow = false
    counts.forEach(answer => answer())
    await view.unmount()
  }
})

test('a refusal, a failure and an answer for a filter that is gone change nothing, say why and keep the words', async () => {
  let reply: () => PrResult<{ changes: PrFilterChange[] } | { refusal: string }> = () => ({ ok: true, value: { refusal: 'GitHub cannot search by size.' } })
  const { host, reads } = countedHost({ requests: { 'prs.ask': () => reply() } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(funnel)
    const before = JSON.stringify(host.data().storage['prs.filters'])
    await view.type(box, 'Only small ones')
    for (const [next, problem] of [
      [reply, 'GitHub cannot search by size.'],
      [() => ({ ok: false, error: '\u2063i18n:prs.askUnusable' }), /^The agent's answer could not be used/],
      [() => ({ ok: true, value: { changes: [{ id: 'own-1', filter: waitingFilter }, { id: 'gone', change: { on: true } }] } }), /^The filters changed meanwhile/],
      [() => { throw new Error('worker gone') }, /worker gone/]
    ] as [typeof reply, string | RegExp][]) {
      reply = next
      await view.press(button(/^Send$/))
      assert.ok(view.find(says(problem)), String(problem))
      assert.equal(view.valueOf(box), 'Only small ones')
      assert.equal(JSON.stringify(host.data().storage['prs.filters']), before)
      assert.equal(view.find(button(/^Undo$/)), null)
    }
    assert.deepEqual(reads, ['review'])
  } finally {
    await view.unmount()
  }
})

test('a recent list keeps its page position during a filter read and when chosen again', async () => {
  const old = [partProject('a/one', 45)]
  const { host, reads } = partsHost(old)
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer(old)
  const view = await mounting
  try {
    await pressed(nodes(now(), 'Button').find(({ props }) => props.children === 'Next'))
    assert.equal(shownRows()[0], 'a/one row 21')
    pressNow(/^Hide work/)
    assert.equal(shownRows()[0], 'a/one row 21')
    await reading(reads, 2)
    void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('a/one') })
    for (let i = 0; i < 5; i++) await turn()
    assert.equal(shownRows()[0], 'a/one row 21')

    pressNow(/^Hide work/)
    assert.equal(shownRows()[0], 'a/one row 21')
    await reading(reads, 3)
    reads[1]!.answer([partProject('x/late', 1)])
    void view.post('prs.part', { read: reads[2]!.read, start: { more: false }, projects: waiting('a/one') })
    for (let i = 0; i < 5; i++) await turn()
    assert.equal(shownRows()[0], 'a/one row 21')
    reads[2]!.answer([partProject('a/one', 45, 'new')])
    await view.settled()
    assert.equal(shownRows()[0], 'a/one new 21')
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('each set of filters keeps its own page and load-more error', async () => {
  const page = (offset: number, next: string | null) => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ number: offset + i, title: `Seed ${offset + i}`, author: 'mina' }))
    return { ...samples.review, projects: [{ key: 'example/app', name: 'App', count: 40, next, error: null, rows }] }
  }
  const more: string[] = []
  let loaded = false
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': ({ filters }) => {
      const tab = asked(filters)
      if (tab !== 'review' && loaded) {
        const first = page(200, null).projects[0]!
        return answer({ [tab]: { ...samples.review, projects: [{ ...first, rows: [...first.rows, ...page(220, null).projects[0]!.rows] }] } })
      }
      return answer({ [tab]: page(tab === 'review' ? 100 : 200, 'next') })
    },
    'prs.more': ({ filters }) => {
      more.push(asked(filters))
      if (asked(filters) === 'review') return { ok: false, error: 'No more today' }
      loaded = true
      return { ok: true, value: page(220, null).projects[0]! }
    }
  } }), locale: 'en' })
  const first = () => view.findAll({ type: 'ListItem' })[0]?.text
  try {
    await view.press({ type: 'Button', text: 'Load more' })
    assert.ok(view.find({ type: 'Callout', text: /No more today/ }))
    await view.press(button(/^Hide work/))
    assert.equal(view.find({ type: 'Callout' }), null)
    await view.press({ type: 'Button', text: 'Load more' })
    assert.match(first()!, /Seed 220/)
    await view.press(button(/^Hide work/))
    assert.match(first()!, /Seed 100/)
    await view.press(button(/^Hide work/))
    assert.match(first()!, /Seed 220/)
    assert.deepEqual(more, ['review', 'reviewAll'])
  } finally {
    await view.unmount()
  }
})

test('an empty list tells whether filters are on', async () => {
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests, 'prs.read': ({ filters }) => answer({ [asked(filters)]: { ...samples.review, projects: [] } })
  } }), locale: 'en' })
  try {
    for (const [name, title] of [['review', /^No PRs match the filters that are on$/], ['everything', /^No open pull requests$/]] as const) {
      await choose(view, name)
      assert.ok(view.find({ type: 'EmptyState', text: title }), view.summary().join('\n'))
    }
  } finally {
    await view.unmount()
  }
})

test('filters changed in another window read even a fresh list and write nothing back', async () => {
  const { host, reads } = countedHost()
  const view = await mount(sidebar, { host, locale: 'en' })
  const written = host.callsOf('storage.set').length
  try {
    for (const name of ['needsReview', 'review', 'needsReview'] as const) {
      await choose(view, name)
      assert.equal(!!view.find(unrequested), name === 'needsReview')
    }
    assert.deepEqual(reads, ['review', 'needsReview', 'review', 'needsReview'])
    // Only the three writes above: an answer to them would make two windows chase each other.
    assert.equal(host.callsOf('storage.set').length, written + 3)
  } finally {
    await view.unmount()
  }
})

/** Storage whose saved filters answer only once released. */
function slowFilters(saved: Seeded) {
  const { wait, open } = gate()
  const kept = { value: filtersOn(...ON[saved]), unreadable: false }
  const { host, reads } = countedHost({ results: {
    'storage.get': async ({ key }: { key: string }) => {
      if (key !== 'prs.filters') return { value: null }
      const { value, unreadable } = kept
      if (unreadable) throw new Error('storage unavailable')
      await wait
      return { value }
    },
    'storage.set': ({ value }: { value: typeof kept.value }) => { kept.value = value; return { ok: true } }
  } })
  return { host, reads, kept, release: open }
}

test('slow saved filters are never drawn or read in another state, and a press made meanwhile wins', async () => {
  for (const [copy, pressed] of [[false, false], [true, false], [true, true]] as const) {
    const { host, reads, kept, release } = slowFilters('reviewAll')
    const { firstFrame, frames, mounting } = mountPending(host, { 'prs.lastFilters': copy ? filtersOn('requested') : null })
    try {
      assert.match(await firstFrame, /Reading pull requests/)
      const wip = (frame: string) => buttonsIn(JSON.parse(frame)).at(-1)
      assert.deepEqual(wip(frames[0]!), copy ? ['Hide work in progress', false] : undefined)
      // The space of the buttons is kept.
      assert.equal(/"height":24\b/.test(frames[0]!), !copy)
      if (pressed) pressNow(/^Hide work/)
      release()
      const view = await mounting
      await view.settled()
      assert.deepEqual(wip(JSON.stringify(now())), ['Hide work in progress', pressed])
      assert.deepEqual(reads, [pressed ? 'review' : 'reviewAll'])
      if (!pressed) assert.ok(!frames.some(frame => wip(frame)?.[1]))
      assert.deepEqual(kept.value, filtersOn('requested', ...pressed ? ['wip'] : []))
      assert.deepEqual(view.persisted.plugin['prs.lastFilters'], kept.value)
    } finally {
      release()
      await (await mounting).unmount()
    }
  }
})

test('unreadable saved filters end as the built-in ones and are not remembered', async () => {
  const { host, reads } = countedHost({ results: { 'storage.get': () => { throw new Error('storage unavailable') } } })
  const { firstFrame, frames, mounting } = mountPending(host)
  const view = await mounting
  try {
    await firstFrame
    assert.deepEqual(buttonsIn(JSON.parse(frames[0]!)), [])
    assert.deepEqual(buttonsIn(now()), [['Review requested 4', true], ['Mine 0', false], ['Hide work in progress', true]])
    assert.deepEqual(reads, ['review'])
    assert.equal(view.persisted.plugin['prs.lastFilters'] ?? null, null)
    assert.equal(host.callsOf('storage.set').length, 0)
  } finally {
    await view.unmount()
  }
})

test('saved filters that do not answer in two seconds are drawn as the built-in ones, and their late answer does not undo a press', async () => {
  const { host, reads, kept, release } = slowFilters('review')
  const { firstFrame, frames, mounting } = mountPending(host)
  try {
    await firstFrame
    assert.deepEqual(buttonsIn(JSON.parse(frames[0]!)), [])
    const deadline = performance.now() + 4000
    while (!(buttonsIn(now()).length && reads.length) && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(buttonsIn(now()).at(-1)![1], true)
    assert.deepEqual(reads, ['review'])
    pressNow(/^Hide work/)
    release()
    const view = await mounting
    await view.settled()
    assert.equal(buttonsIn(now()).at(-1)![1], false)
    assert.deepEqual(reads, ['review', 'reviewAll'])
    assert.deepEqual(kept.value, filtersOn('requested'))
  } finally {
    release()
    await (await mounting).unmount()
  }
})

test('reopening the sidebar draws the last filters and search at once', async () => {
  let kept: PrView | undefined
  let wait = Promise.resolve()
  const { host, reads } = countedHost({ requests: { 'prs.cache': async ({ slot, view }) => {
    if (view) { kept = view; return {} }
    await wait
    return slot !== undefined || !kept ? {} : { view: kept }
  } } })
  const before = await mount(sidebar, { host, locale: 'en' })
  await before.press(button(/^Mine/))
  await before.press(button(/^Review requested/))
  await before.type({ type: 'Input' }, 'billing')
  await before.unmount()
  const copies = before.persisted.plugin

  const { wait: held, open } = gate()
  wait = held
  const { firstFrame, frames, mounting } = mountPending(host, copies)
  try {
    await firstFrame
    open()
    await mounting
    for (const frame of frames) {
      assert.deepEqual(buttonsIn(JSON.parse(frame)).map(([, on]) => on), [false, true, true])
      assert.equal(drawn(JSON.parse(frame), 'Input', '')!.props.value, 'billing')
    }
    assert.equal(reads.at(-1), 'mine')
  } finally {
    open()
    await (await mounting).unmount()
  }
})

test('the tab, the checkboxes and the labels saved before the update become filters once, from the first draw on', async () => {
  const cases: { tab?: string; assignedOnly?: boolean; hideInProgress?: boolean; labels?: string; reads: string; on: string[]; kept: string[] }[] = [
    { reads: 'review', on: ['requested', 'wip'], kept: ['requested', 'mine', 'wip'] },
    { tab: 'review', assignedOnly: false, reads: 'needsReview', on: ['requested', 'unapproved', 'wip'], kept: ['requested', 'mine', 'unapproved', 'wip'] },
    { tab: 'review', hideInProgress: false, reads: 'reviewAll', on: ['requested'], kept: ['requested', 'mine', 'wip'] },
    { tab: 'mine', assignedOnly: false, reads: 'mine', on: ['mine', 'wip'], kept: ['requested', 'mine', 'unapproved', 'wip'] },
    { tab: 'all', reads: 'all', on: ['wip'], kept: ['requested', 'mine', 'wip'] },
    { tab: 'all', hideInProgress: false, reads: 'everything', on: [], kept: ['requested', 'mine', 'wip'] },
    { labels: ' On hold ,wip', reads: 'review-requested:@me -label:"On hold","wip"', on: ['requested', 'wip'], kept: ['requested', 'mine', 'wip'] },
    { labels: ' , ', reads: 'reviewAll', on: ['requested'], kept: ['requested', 'mine'] }
  ]
  for (const { tab, assignedOnly, hideInProgress, labels, reads: list, on, kept } of cases) {
    const storage = { ...(assignedOnly !== undefined && { 'prs.assignedOnly': assignedOnly }), ...(hideInProgress !== undefined && { 'prs.hideInProgress': hideInProgress }) }
    const { host, reads } = countedHost({ storage, settings: labels === undefined ? {} : { inProgressLabels: labels } })
    // What 0.10.0 left for the first draw.
    const { frames, mounting } = mountPending(host, {
      'prs.lastView': { tab: tab ?? 'review', search: '' }, 'prs.lastAssigned': assignedOnly ?? true, 'prs.lastHideInProgress': hideInProgress ?? true,
      'prs.lastLabels': labels === undefined ? ['WIP', 'DMG'] : labels.split(',').map(label => label.trim()).filter(Boolean)
    })
    let view = await mounting
    try {
      assert.deepEqual(reads, [list])
      const saved = host.data().storage['prs.filters'] as { id: string; on: boolean; kept: boolean }[]
      assert.deepEqual([saved.filter(filter => filter.on).map(({ id }) => id), saved.filter(filter => filter.kept).map(({ id }) => id)], [on, kept], list)
      const states = (frame: unknown) => buttonsIn(frame).map(([, on]) => on)
      for (const frame of frames) assert.deepEqual(states(JSON.parse(frame)), states(now()), list)
      await view.press(button(/^Mine/))
      await view.unmount()
      // The old choices count only once.
      view = await mount(sidebar, { host, locale: 'en' })
      assert.equal(buttonsIn(now()).find(([text]) => String(text).startsWith('Mine'))![1], tab !== 'mine')
    } finally {
      await view.unmount()
    }
  }
})

test('counts come after the list, are asked for once while fresh, and a failure shows none', async () => {
  const { wait, open } = gate()
  const lists: string[][] = []
  let failing = false
  const { host } = countedHost({ requests: { 'prs.counts': async ({ lists: sets }) => {
    lists.push(sets.map(set => asked(set)))
    await wait
    return failing ? { ok: false, error: 'not counted' } : listRequests['prs.counts']({ lists: sets })
  } } })
  const { mounting } = mountPending(host)
  try {
    for (let i = 0; i < 200 && !lists.length; i++) await turn()
    assert.deepEqual(buttonsIn(now()).map(([text]) => text), ['Review requested 4', 'Mine …', 'Hide work in progress'])
    open()
    const view = await mounting
    assert.deepEqual(buttonsIn(now()).map(([text]) => text), ['Review requested 4', 'Mine 0', 'Hide work in progress'])
    await view.press(button(/^Mine/))
    await view.press(button(/^Mine/))
    assert.deepEqual(lists, [['review', 'mine', 'unapproved']])
    failing = true
    await view.press(button(/^Hide work/))
    assert.deepEqual(lists.at(-1), ['reviewAll', 'mineAll', 'unapprovedAll'])
  } finally {
    open()
    await (await mounting).unmount()
  }
})

test('counts that cannot be read are not replaced by the ones for other filters, and hidden repositories are named', async () => {
  let failing = false
  const named: unknown[] = []
  const { host } = countedHost({ storage: { 'prs.hidden': [repo('b/bee')] }, requests: {
    'prs.counts': ({ lists, hidden }) => { named.push(hidden); return failing ? { ok: false, error: 'not counted' } : { ok: true, value: lists.map(() => 3) } }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.equal(buttonsIn(now())[1]![0], 'Mine 3')
    failing = true
    // The same question again: the last answer still stands.
    await view.press({ type: 'IconButton', label: 'Refresh' })
    assert.equal(buttonsIn(now())[1]![0], 'Mine 3')
    await view.press(button(/^Hide work/))
    assert.equal(buttonsIn(now())[1]![0], 'Mine')
    assert.deepEqual(named, Array(3).fill([repo('b/bee')]))
  } finally {
    await view.unmount()
  }
})

test('a save still unanswered when the sidebar closed does not keep the next one from following other windows', async () => {
  const { wait, open } = gate()
  const some = async () => { for (let i = 0; i < 30; i++) await turn() }
  const saved = { storage: { 'prs.filters': filtersOn('requested', 'wip') } }
  const { host } = countedHost(saved)
  host.respond('storage.set', async () => { await wait; return { ok: true } })
  const first = await mountPending(host).mounting
  pressNow(/^Hide work/)
  await some()
  void first.unmount()

  const { host: after } = countedHost(saved)
  // The kit's own mount and acts wait for that save too.
  const { mounting } = mountPending(after)
  try {
    await some()
    assert.deepEqual(buttonsIn(now()).at(-1), ['Hide work in progress', true])
    void storage.set('prs.filters', filtersOn('requested'))
    await some()
    assert.deepEqual(buttonsIn(now()).at(-1), ['Hide work in progress', false])
  } finally {
    open()
    await (await mounting).unmount()
  }
})

test('a merged PR leaves every kept list and its counts at once, with several filters on too', async () => {
  let offline = false
  const { host } = countedHost({ requests: { 'prs.read': input => offline ? { ok: false, error: 'offline' } : listRequests['prs.read'](input),
    'prs.counts': input => offline ? { ok: false, error: 'offline' } : listRequests['prs.counts'](input) } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await choose(view, 'needsReview')
    assert.ok(view.find(retryRow))
    offline = true // GitHub's own answer must not be what takes it out.
    await view.post('prs.reviewed', { account: 'dev', key: 'example/web-app', merged: 318 })
    assert.equal(view.find(retryRow), null)
    assert.ok(view.find(unrequested))
    assert.equal(buttonsIn(now())[0]![0], 'Review requested 3')
  } finally {
    await view.unmount()
  }
})

test('the open list of filters and full rows stay within what Orca draws', async () => {
  const labels = Array.from({ length: 8 }, (_, i) => ({ name: `label ${i}`, color: 'd73a49' }))
  const projects = Array.from({ length: 50 }, (_, i) => ({ ...partProject(`example/project-${i}`, 20), rows: partProject('x/y', 20).rows.map(row => ({
    ...row, labels, created: 1, updated: 1, review: 'required' as const, checks: 'passed' as const, comments: 3 })) }))
  const view = await mount(sidebar, { host: countedHost({ requests: { 'prs.read': answer({ review: { ...samples.review, projects } }) } }).host, locale: 'en' })
  try {
    await view.press(funnel)
    assert.equal(view.findAll({ type: 'Checkbox' }).length, 4)
    assert.equal(view.findAll({ type: 'ListItem' }).length, 50)
    assert.deepEqual([...view.refusals, ...view.errors], [])
  } finally {
    await view.unmount()
  }
})

/** The group titles in the order drawn, from the panel's own frame: the kit redraws only once every answer is in. */
function groupsOf(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(groupsOf)
  if (!node || typeof node !== 'object') return []
  const { type, props } = node as Drawn
  if (type === 'Row' && Array.isArray(props.children)) {
    const [heading, badge] = props.children as Drawn[]
    if (badge?.type === 'Badge') return [`(${badge.props.children}) ${nodes(heading, 'Collapsible')[0]!.props.title}`]
  }
  return groupsOf(props?.children)
}
const shownGroups = () => groupsOf(sidebar.default())
// Two repositories share a name; only the owner tells them apart.
const orderKeys = ['alpha/app', 'beta/app', 'example/docs', 'example/web']
const orderPage = {
  at: Date.now(), warning: null,
  projects: orderKeys.map((key, i) => ({ key, name: i < 2 ? 'app' : key.split('/')[1]!, count: i + 1, next: null, error: null,
    rows: Array.from({ length: i + 1 }, (_, j) => ({ number: 100 - j, title: `${key} row ${j}`, author: 'mina' })) }))
}
const natural = ['(1) app', '(2) app', '(3) docs', '(4) web']
/** A host whose order answer and account can change, counting what is asked of GitHub. */
function orderedHost(start: PrOrder, search?: ReturnType<typeof scopedSearch>) {
  const now = { order: start, account: 'dev', wait: Promise.resolve(), reads: [] as string[] }
  const host = mockHost({ requests: {
    ...listRequests,
    ...(search && { 'prs.search': search.reply }),
    'prs.order': () => now.order,
    'prs.account': async () => { await now.wait; return { ok: true, value: now.account } },
    'prs.read': ({ filters }) => {
      now.reads.push(asked(filters))
      return answer({ [asked(filters)]: { ...orderPage, at: Date.now() } }, now.account, null)
    },
    'prs.open': ({ key, number }) => ({ ok: true, value: `${key}#${number}` })
  } })
  return { host, now }
}
const lookAt = (workspaceId: string, terminals: { id: string }[] = []) => ({ context: { workspaceId, displayName: workspaceId, branch: 'main', terminals } })

test('the focused project comes first, then recent ones, then the rest as before, in every list', async () => {
  for (const [order, expected] of [
    [{ focused: 'beta/app', recent: ['example/web', 'beta/app'] }, ['(2) app', '(4) web', '(1) app', '(3) docs']],
    [{ focused: 'other/app', recent: ['example/docs', 'gone/repo', 'beta/app'] }, ['(3) docs', '(2) app', '(1) app', '(4) web']],
    [{ focused: null, recent: [] }, natural]
  ] as const) {
    const { host } = orderedHost({ ...order, recent: [...order.recent] })
    const view = await mount(sidebar, { host, locale: 'en' })
    try {
      for (const tab of ['review', 'mine', 'all'] as const) {
        await choose(view, tab)
        assert.deepEqual(shownGroups(), expected)
      }
      await choose(view, 'review')
      assert.deepEqual(view.findAll({ type: 'ListItem', text: /web row/ }).map(row => /row \d/.exec(row.text)![0]), ['row 0', 'row 1', 'row 2', 'row 3'])
      assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
    } finally {
      await view.unmount()
    }
  }
})

test('switching workspace moves its project up before any GitHub answer and keeps folds and search', async () => {
  const scope = scopedSearch(['example/docs', 'example/web'])
  const { host, now: orderState } = orderedHost({ focused: 'alpha/app', recent: [] }, scope)
  const view = await mount(sidebar, { host, locale: 'en' })
  let release = () => {}
  try {
    await view.emit('workspace.changed', lookAt('one'))
    await view.toggle({ type: 'Collapsible', label: /docs/ })
    await view.type({ type: 'Input' }, 'example/')
    await scope.settled(view)
    const searchGroups = () => nodes(now(), 'List').flatMap(list => typeof list.props.label === 'string' ? [list.props.label] : [])
    assert.deepEqual(searchGroups(), ['docs', 'web'])
    orderState.wait = new Promise<void>(resolve => { release = resolve })
    orderState.order = { focused: 'example/web', recent: [] }
    const switched = view.emit('workspace.changed', lookAt('two'))
    for (let i = 0; i < 20 && searchGroups()[0] !== 'web'; i++) await new Promise<void>(resolve => setImmediate(() => resolve()))
    assert.deepEqual(searchGroups(), ['web', 'docs'])
    release()
    await switched
    assert.deepEqual(orderState.reads, ['review'])
    await view.type({ type: 'Input' }, '', { replace: true })
    assert.deepEqual(shownGroups(), ['(4) web', '(1) app', '(2) app', '(3) docs'])
    assert.equal(view.valueOf({ type: 'Collapsible', label: /docs/ }), false)
  } finally {
    release()
    await view.unmount()
  }
})

test('a press, a refresh or a new terminal does not move the groups; reopening or a workspace switch does', async () => {
  const { host, now } = orderedHost({ focused: null, recent: [] })
  const { frames, mounting } = mountPending(host)
  const view = await mounting
  /** Every order drawn from the moment the sidebar shows again. */
  const reopened = async () => {
    const hidden = frames.length
    await view.setVisible(true)
    const drawnOrders = frames.slice(hidden).map(frame => groupsOf(JSON.parse(frame)).join())
    return [...new Set(drawnOrders)]
  }
  try {
    await view.emit('workspace.changed', lookAt('one'))
    await view.press({ type: 'ListItem', text: /docs row 1/ })
    now.order = { focused: null, recent: ['example/docs'] }
    await view.post('prs.opened', null)
    await view.press({ type: 'IconButton', label: 'Refresh' })
    await view.post('prs.reviewed', { account: 'dev', key: 'example/docs' })
    await view.emit('workspace.changed', lookAt('one', [{ id: 'new' }]))
    assert.equal(now.reads.length, 3)
    assert.deepEqual(shownGroups(), natural)

    await view.setVisible(false)
    assert.deepEqual(await reopened(), ['(3) docs,(1) app,(2) app,(4) web'])
    await view.setVisible(false)
    // Opened by URL while the sidebar is hidden.
    now.order = { focused: null, recent: ['example/web', 'example/docs'] }
    await view.post('prs.opened', null)
    assert.deepEqual(await reopened(), ['(4) web,(3) docs,(1) app,(2) app'])

    now.order = { focused: null, recent: ['beta/app', 'example/web', 'example/docs'] }
    await view.emit('workspace.changed', lookAt('two'))
    assert.deepEqual(shownGroups(), ['(2) app', '(4) web', '(3) docs', '(1) app'])
  } finally {
    await view.unmount()
  }
})

test('the first list drawn is already in order, though the order answers after the saved list', async () => {
  const { host } = orderedHost({ focused: 'example/web', recent: ['example/docs'] })
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const slow = mockHost({ requests: {
    ...listRequests,
    'prs.cache': ({ slot }) => slot === 0 ? { account: 'dev', key: keys.review, page: orderPage, offset: 0 } : {},
    'prs.order': async () => { await wait; return { focused: 'example/web', recent: ['example/docs'] } }
  } })
  for (const used of [slow, host]) {
    const { firstFrame, frames, mounting } = mountPending(used)
    try {
      await firstFrame
      for (let i = 0; i < 5; i++) await new Promise<void>(resolve => setImmediate(() => resolve()))
      if (used === slow) assert.deepEqual(shownGroups(), [])
      release()
      await mounting
      const lists = frames.map(frame => groupsOf(JSON.parse(frame))).filter(groups => groups.length)
      assert.ok(lists.length)
      for (const groups of lists) assert.deepEqual(groups, ['(4) web', '(3) docs', '(1) app', '(2) app'])
    } finally {
      release()
      await (await mounting).unmount()
    }
  }
})

test('another account starts without the recent projects of the one before', async () => {
  const { host, now } = orderedHost({ focused: null, recent: ['example/web'] })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.equal(shownGroups()[0], '(4) web')
    now.account = 'another'
    now.order = { focused: null, recent: [] }
    await view.press({ type: 'IconButton', label: 'Refresh' })
    assert.deepEqual(shownGroups(), natural)
  } finally {
    await view.unmount()
  }
})

test('Refresh looks like a button and turns into a spinner in the same space only while a refresh the person started runs', async () => {
  let release = () => {}
  let wait = Promise.resolve()
  let started = () => {}
  let failure = ''
  let reads = 0
  let at = Date.now() - 301_000
  const host = mockHost({ requests: {
    ...listRequests,
    'prs.read': async input => {
      reads++
      started()
      await wait
      if (failure) return { ok: false, error: failure }
      return answer({ [asked(input.filters)]: { ...samples.review, at } })
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const button = () => drawn(sidebar.default(), 'IconButton', '')!.props as unknown as { variant?: string; disabled?: boolean; onPress(): unknown }
  const spinner = () => drawn(sidebar.default(), 'Spinner', '')?.props as { label?: string } | undefined
  // The button's own box, and the space both share.
  const boxes = () => {
    const found: { width?: number; height?: number }[] = []
    const walk = (node: unknown, inside: { width?: number; height?: number }[]) => {
      if (Array.isArray(node)) return node.forEach(child => walk(child, inside))
      if (!node || typeof node !== 'object') return
      const { type, props } = node as { type: string; props: { icon?: string; width?: number; height?: number; children?: unknown } }
      if (props?.icon === 'refresh') found.push(...inside)
      walk(props?.children, type === 'Box' ? [...inside, { width: props.width, height: props.height }] : inside)
    }
    walk(sidebar.default(), [])
    return found.slice(-2)
  }
  const pause = async (act: () => Promise<void>) => {
    wait = new Promise<void>(resolve => { release = resolve })
    const reading = new Promise<void>(resolve => { started = resolve })
    const done = act()
    await reading
    return { done } // Not the promise itself: awaiting this must not wait for the refresh.
  }
  try {
    assert.equal(button().variant, 'outline')
    assert.equal(spinner(), undefined)
    assert.deepEqual(boxes(), [{ width: 32, height: 32 }, { width: 32, height: 32 }])

    // On its own: no spinner, and the button can still be pressed.
    const background = await pause(() => view.emit('workspace.changed', lookAt('other')))
    assert.equal(spinner(), undefined)
    assert.ok(!button().disabled)
    release()
    await background.done

    at = Date.now()
    const before = reads
    const press = await pause(() => view.press({ type: 'IconButton', label: 'Refresh' }))
    assert.equal(spinner()?.label, 'Reading pull requests…')
    // Still there and enabled, so it keeps the keyboard focus; only its space is given to the spinner.
    assert.ok(!button().disabled)
    assert.deepEqual(boxes(), [{ width: 32, height: 32 }, { width: 0, height: 0 }])
    button().onPress()
    release()
    await press.done
    assert.equal(reads, before + 1)
    assert.equal(spinner(), undefined)
    assert.ok(view.findAll({ type: 'RelativeTime' }).some(time => time.props.at === at))

    failure = 'GitHub is unavailable'
    const failing = await pause(() => view.press({ type: 'IconButton', label: 'Refresh' }))
    assert.ok(spinner())
    release()
    await failing.done
    assert.equal(spinner(), undefined)
    assert.deepEqual(boxes(), [{ width: 32, height: 32 }, { width: 32, height: 32 }])
    assert.ok(view.find({ type: 'Callout', text: /GitHub is unavailable/ }))
  } finally {
    release()
    await view.unmount()
  }
})

const gate = () => {
  let open!: () => void
  return { wait: new Promise<void>(resolve => { open = resolve }), open: () => open() }
}
const turn = () => new Promise<void>(resolve => setImmediate(() => resolve()))
const partProject = (key: string, count: number, title = 'row'): PrProject => ({ key, name: key.split('/')[1]!, count, next: null, error: null,
  rows: Array.from({ length: count }, (_, i) => ({ number: i + 1, title: `${key} ${title} ${i + 1}`, author: 'mina' })) })
const waiting = (...keys: string[]) => keys.map(key => ({ ...partProject(key, 0), loading: true as const }))
/** A host whose reads answer only when told, one at a time. The kit's own finders wait for them, so look at what the panel draws now. */
function partsHost(cached?: PrProject[], searching?: Promise<void>) {
  const reads: { read: number; hidden: string[]; missing: boolean; answer(projects: PrProject[], at?: number, more?: boolean): void; fail(error: string): void }[] = []
  const now = { account: 'dev', hold: Promise.resolve(), checks: 0, live: 0, most: 0 }
  const told: string[][] = []
  const opened: string[] = []
  const host = mockHost({ requests: {
    ...listRequests,
    'prs.account': async () => {
      const { account } = now
      now.checks++
      now.most = Math.max(now.most, ++now.live)
      await now.hold
      now.live--
      return account ? { ok: true, value: account } : { ok: false, error: '\u2063i18n:gh.err.auth' }
    },
    'prs.counts': { ok: false, error: 'not counted' },
    ...(searching && { 'prs.search': async () => { await searching; return searchSample('') } }),
    'prs.cache': ({ slot, hidden }) => {
      if (hidden) told.push(hidden.map(repo => repo.key))
      return slot === 0 && cached ? { account: 'dev', key: keys.review, offset: 0, page: { at: 1_000, warning: null, more: false, stale: true, projects: cached } } : {}
    },
    'prs.read': ({ filters, read, hidden, missing }) => new Promise<PrResult<PrRead>>(resolve => reads.push({ read: read!, hidden: hidden!.map(repo => repo.key), missing: missing!,
      answer: (projects, at = Date.now(), more = false) => resolve({ ok: true, value: { account: now.account, current: null, list: { [searchOf(filters)]: { at, warning: null, more, projects } } } }), fail: error => resolve({ ok: false, error }) })),
    'prs.open': ({ key, number }) => { opened.push(`${key}#${number}`); return { ok: true, value: `${key}#${number}` } }
  } })
  return { host, reads, now, told, opened }
}
async function reading(reads: unknown[], count: number) {
  for (let i = 0; i < 200 && reads.length < count; i++) await turn()
  assert.equal(reads.length, count)
}
type Node = { type: string; key?: string; props: Record<string, unknown> & { children?: unknown } }
function nodes(node: unknown, type: string): Node[] {
  if (Array.isArray(node)) return node.flatMap(child => nodes(child, type))
  if (!node || typeof node !== 'object') return []
  const element = node as Node
  return [...(element.type === type ? [element] : []), ...nodes(element.props?.children, type)]
}
const now = () => sidebar.default()
const shownRows = () => nodes(now(), 'ListItem').filter(row => row.props.onPress).map(row => /"((?:\w+\/\w+) \w+ \d+)"/.exec(JSON.stringify(row))![1])
const requestedLabel = () => nodes(now(), 'Button')[0]!.props.children
const groupTree = (title: string) => JSON.stringify(nodes(now(), 'Stack').find(group => group.key && String(groupsOf(group)) === title))

test('projects show in their place while loading, arrived rows open meanwhile, and empty ones leave together at the end', async () => {
  const searching = gate()
  const { host, reads, opened } = partsHost(undefined, searching.wait)
  const { mounting, change } = mountPending(host)
  await reading(reads, 1)
  const post = async (projects: PrProject[], start?: { more: boolean }) => {
    void view.post('prs.part', { read: reads[0]!.read, projects, ...(start && { start }) })
    for (let i = 0; i < 5; i++) await turn()
  }
  // `mount` resolves once every answer is in, so the first read is let go and a second one is watched.
  reads[0]!.fail('GitHub is unavailable')
  const view = await mounting
  await view.setVisible(false)
  const again = view.setVisible(true)
  await reading(reads, 2)
  reads.shift()
  try {
    await post(waiting('a/one', 'b/two', 'c/three'), { more: false })
    assert.deepEqual(shownGroups(), ['(…) one', '(…) two', '(…) three'])
    assert.equal(nodes(now(), 'ListItem').length, 3)
    assert.deepEqual(shownRows(), [])
    await post([partProject('c/three', 1), partProject('a/one', 0)])
    assert.deepEqual(shownGroups(), ['(0) one', '(…) two', '(1) three'])
    assert.deepEqual(shownRows(), ['c/three row 1'])
    assert.equal(requestedLabel(), 'Review requested')
    ;(nodes(now(), 'ListItem').find(row => row.props.onPress)!.props.onPress as () => void)()
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(opened, ['c/three#1'])

    // Opening can switch the workspace; the running read goes on.
    void view.emit('workspace.changed', lookAt('elsewhere'))
    for (let i = 0; i < 5; i++) await turn()
    assert.equal(reads.length, 1)

    change('Input', 'nothing like it')
    for (let i = 0; i < 5; i++) await turn()
    assert.equal(nodes(now(), 'EmptyState').length, 0)
    assert.deepEqual(shownRows(), ['c/three row 1'])
    change('Input', '')
    searching.open()
    reads[0]!.answer([partProject('a/one', 0), partProject('b/two', 2), partProject('c/three', 1)])
    await again
    assert.deepEqual(shownGroups(), ['(2) two', '(1) three'])
    assert.equal(requestedLabel(), 'Review requested 3')
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    searching.open()
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('a background refresh replaces each project when it arrives and touches nothing else', async () => {
  const old = [partProject('a/one', 1), partProject('b/two', 2), partProject('c/three', 1), partProject('d/none', 0)]
  const { host, reads } = partsHost(old)
  const { frames, mounting } = mountPending(host)
  await reading(reads, 1)
  // The kept list is drawn, with its own age, before GitHub's list.
  assert.deepEqual(shownGroups(), ['(1) one', '(2) two', '(1) three'])
  assert.equal(nodes(now(), 'RelativeTime')[0]!.props.at, 1_000)
  reads[0]!.answer(old)
  const view = await mounting
  try {
    await view.toggle({ type: 'Collapsible', label: /three/ })
    const refresh = view.post('prs.reviewed', { account: 'dev', key: 'a/one' })
    await reading(reads, 2)
    const send = async (projects: PrProject[], start?: { more: boolean }) => {
      void view.post('prs.part', { read: reads[1]!.read, projects, ...(start && { start }) })
      for (let i = 0; i < 5; i++) await turn()
    }
    const before = filterRow()
    const drawn = frames.length
    await send(waiting('a/one', 'b/two', 'c/three', 'd/none'), { more: false })
    assert.equal(filterRow(), before)
    const [one, three] = [groupTree('(1) one'), groupTree('(1) three')]
    await send([partProject('b/two', 2, 'changed')])
    assert.deepEqual(shownRows(), ['a/one row 1', 'b/two changed 1', 'b/two changed 2'])
    assert.equal(groupTree('(1) one'), one)
    assert.equal(groupTree('(1) three'), three)
    await send([partProject('a/one', 0)])
    assert.deepEqual(shownGroups(), ['(0) one', '(2) two', '(1) three'])
    reads[1]!.answer([partProject('a/one', 0), partProject('b/two', 2, 'changed'), partProject('c/three', 1), partProject('d/none', 0)])
    await refresh
    assert.deepEqual(shownGroups(), ['(2) two', '(1) three'])
    assert.equal(view.valueOf({ type: 'Collapsible', label: /three/ }), false)
    assert.ok(frames.slice(drawn).every(frame => !/Reading pull requests…"[^}]*lines|\(…\)|d\/none/.test(frame)))
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('late parts are dropped after a filter or account change and after a newer refresh', async () => {
  const old = [partProject('a/one', 1)]
  for (const change of ['filter', 'refresh', 'account'] as const) {
    const { host, reads, now: state } = partsHost(old)
    const { mounting } = mountPending(host)
    await reading(reads, 1)
    reads[0]!.answer(old)
    const view = await mounting
    try {
      void view.post('prs.reviewed', { account: 'dev', key: 'a/one' })
      await reading(reads, 2)
      void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('a/one', 'n/new') })
      for (let i = 0; i < 5; i++) await turn()
      if (change === 'filter') void choose(view, 'mine')
      if (change === 'account') state.account = 'another'
      if (change === 'account' || change === 'refresh') {
        for (const visible of [false, true]) {
          void view.setVisible(visible)
          for (let i = 0; i < 5; i++) await turn()
          now()
        }
      }
      await reading(reads, 3)
      // Back on a half-read list: nothing blinks while the next read starts.
      if (change === 'refresh') assert.deepEqual(shownGroups(), ['(1) one', '(…) new'])
      const before = JSON.stringify(now())
      const late = reads[1]!.read
      void view.post('prs.part', { read: late, start: { more: false }, projects: waiting('a/one', 'x/late') })
      void view.post('prs.part', { read: late, projects: [partProject('a/one', 1, 'late')] })
      for (let i = 0; i < 5; i++) await turn()
      assert.equal(JSON.stringify(now()), before, change)
      // The running read's own parts still arrive.
      void view.post('prs.part', { read: reads.at(-1)!.read, start: { more: false }, projects: waiting('n/new') })
      for (let i = 0; i < 5; i++) await turn()
      assert.deepEqual(shownGroups(), ['(…) new'], change)
      if (change === 'filter') {
        for (const read of reads) read.answer(old)
        void choose(view, 'review')
        await reading(reads, 4)
        reads[3]!.answer(old)
        await view.settled()
        assert.deepEqual(shownRows(), ['a/one row 1'], change)
      }
    } finally {
      for (let i = 0; i < 20; i++) { for (const read of reads) read.answer([]); await turn() }
      await view.unmount()
    }
  }
})

test('coming back during a read takes away the rows of an account that is no longer signed in', async () => {
  for (const gone of ['another', ''] as const) {
    const old = [partProject('a/one', 1)]
    const { host, reads, now: state } = partsHost(old)
    const { mounting } = mountPending(host)
    await reading(reads, 1)
    reads[0]!.answer(old)
    const view = await mounting
    try {
      void view.press({ type: 'IconButton', label: 'Refresh' })
      await reading(reads, 2)
      state.account = gone
      void view.emit('workspace.changed', lookAt('elsewhere'))
      for (let i = 0; i < 20; i++) await turn()
      assert.deepEqual(shownRows(), [])
      assert.equal(reads.length, gone ? 3 : 2)
    } finally {
      for (let i = 0; i < 20; i++) { for (const read of reads) read.answer([]); await turn() }
      await view.unmount()
    }
  }
})

test('rows and "Load more" stay enabled while they work, and a second press asks for nothing twice', async () => {
  const base = samples.review.projects[0]!
  const project = { ...base, count: base.rows.length + 1, next: 'later' }
  const { wait, open } = gate()
  const asked: string[] = []
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
    ...listRequests,
    'prs.read': answer({ review: { ...samples.review, projects: [project] } }),
    'prs.open': async ({ key, number }) => { asked.push('open'); await wait; return { ok: true, value: `${key}#${number}` } },
    'prs.more': async () => { asked.push('more'); await wait; return { ok: true, value: { ...project, next: null, rows: [] } } }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  // The kit's own acts wait for the answer, so look at what the panel draws now.
  const controls = () => [...nodes(now(), 'ListItem'), ...nodes(now(), 'Button').filter(({ props }) => props.size === 'sm')].map(({ props }) => props as { disabled?: boolean; onPress(): void })
  try {
    assert.ok(base.rows.length > 1)
    assert.equal(controls().length, base.rows.length + 1)
    for (let round = 0; round < 2; round++) {
      for (const control of controls()) control.onPress()
      for (let i = 0; i < 5; i++) await turn()
    }
    assert.deepEqual(asked, ['open', 'more'])
    assert.match(JSON.stringify(now()), /Opening…/)
    assert.ok(controls().every(control => !control.disabled))
  } finally {
    open()
    for (let i = 0; i < 5; i++) await turn()
    await view.unmount()
  }
})

test('the last row pressed while another opens is opened after it, one request at a time', async () => {
  const [a, b] = [318, 311]
  const cases = [
    { name: 'success', presses: [a, b], asked: [a, b], label: b },
    { name: 'failure', presses: [a, b], asked: [a, b], label: b },
    { name: 'same row again', presses: [a, b, a], asked: [a], label: a },
    { name: 'account change', presses: [a, b], asked: [a], label: b },
    { name: 'closed panel', presses: [a, b], asked: [a], label: b }
  ]
  for (const { name, presses, asked: expected, label } of cases) {
    const { wait, open } = gate()
    const asked: number[] = []
    let account = 'dev'
    let live = 0
    let most = 0
    const host = mockHost({ capabilities: ['workspace:read', 'storage:own', 'settings:own'], requests: {
      ...listRequests,
      'prs.account': () => ({ ok: true, value: account }),
      'prs.open': async ({ key, number }) => {
        asked.push(number)
        most = Math.max(most, ++live)
        await wait
        live--
        return name === 'failure' && number === a ? { ok: false, error: 'The workspace was removed' } : { ok: true, value: `${key}#${number}` }
      }
    } })
    const view = await mount(sidebar, { host, locale: 'en' })
    const row = (number: number) => nodes(now(), 'ListItem').find(item => JSON.stringify(item).includes(`#${number}"`))!
    const settle = async () => { for (let i = 0; i < 20; i++) await turn() }
    try {
      for (const number of presses) (row(number).props as unknown as { onPress(): void }).onPress()
      await settle()
      assert.deepEqual(asked, [a], name)
      assert.deepEqual([a, b].filter(number => JSON.stringify(row(number)).includes('Opening…')), [label], name)
      if (name === 'account change') {
        account = 'other'
        void view.emit('workspace.changed', lookAt('elsewhere'))
        await settle()
      }
      if (name === 'closed panel') await view.unmount()
      open()
      await settle()
      assert.deepEqual(asked, expected, name)
      assert.equal(most, 1, name)
      if (name !== 'closed panel') assert.ok(!JSON.stringify(now()).includes('Opening…'), name)
    } finally {
      open()
      if (name !== 'closed panel') await view.unmount()
    }
  }
})

test('"Load more" stays as it is for checks and reads nobody asked for, and never turns off for a pressed refresh', async () => {
  const old = [{ ...partProject('a/one', 1), next: 'later' }]
  const { host, reads, now: state } = partsHost(old)
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer(old)
  const view = await mounting
  const button = () => nodes(now(), 'Button').filter(({ props }) => props.size === 'sm').map(({ props }) => [props.children, !!props.disabled])
  const check = gate()
  try {
    assert.deepEqual(button(), [['Load more', false]])
    state.hold = check.wait
    void view.emit('workspace.changed', lookAt('elsewhere'))
    for (let i = 0; i < 5; i++) await turn()
    assert.equal(state.live, 1)
    assert.deepEqual(button(), [['Load more', false]])
    check.open()
    for (let i = 0; i < 5; i++) await turn()
    assert.equal(reads.length, 1)
    assert.deepEqual(button(), [['Load more', false]])

    void view.post('prs.reviewed', { account: 'dev', key: 'a/one' })
    await reading(reads, 2)
    void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('a/one') })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(button(), [['Load more', false]])
    reads[1]!.answer(old)
    for (let i = 0; i < 5; i++) await turn()

    void view.press({ type: 'IconButton', label: 'Refresh' })
    await reading(reads, 3)
    assert.deepEqual(button(), [['Reading pull requests…', false]])
    reads[2]!.answer(old)
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(button(), [['Load more', false]])
  } finally {
    check.open()
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('many workspace events check the account one at a time and still notice another account', async () => {
  const old = [partProject('a/one', 1)]
  for (const during of ['check', 'read'] as const) {
    const { host, reads, now: state } = partsHost(old)
    const { mounting } = mountPending(host)
    await reading(reads, 1)
    reads[0]!.answer(old)
    const view = await mounting
    const check = gate()
    try {
      if (during === 'read') {
        void view.press({ type: 'IconButton', label: 'Refresh' })
        await reading(reads, 2)
      }
      Object.assign(state, { hold: check.wait, checks: 0, most: 0 })
      for (let i = 0; i < 10; i++) {
        void view.emit('workspace.changed', lookAt('elsewhere'))
        await turn()
        // Switched after the first check was asked: only a later one can tell.
        if (i === 4) state.account = 'another'
      }
      assert.deepEqual([state.checks, state.most], [1, 1], during)
      check.open()
      for (let i = 0; i < 20; i++) await turn()
      assert.equal(state.most, 1, during)
      assert.deepEqual(shownRows(), [], during)
    } finally {
      check.open()
      for (let i = 0; i < 20; i++) { for (const read of reads) read.answer([]); await turn() }
      await view.unmount()
    }
  }
})

test('a background read that fails halfway keeps what arrived, claims no total and is read again', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.fail('GitHub is unavailable')
  const view = await mounting
  try {
    assert.equal(view.find({ type: 'EmptyState' }), null)
    await view.setVisible(false)
    const retry = view.setVisible(true)
    await reading(reads, 2)
    void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('a/one', 'b/two') })
    void view.post('prs.part', { read: reads[1]!.read, projects: [partProject('b/two', 1)] })
    for (let i = 0; i < 5; i++) await turn()
    reads[1]!.fail('GitHub is unavailable')
    await retry
    assert.deepEqual(shownGroups(), ['(1) two'])
    assert.equal(requestedLabel(), 'Review requested')
    assert.ok(view.find({ type: 'Callout', text: /GitHub is unavailable/ }))
    await view.setVisible(false)
    const back = view.setVisible(true)
    await reading(reads, 3)
    // Opening a PR can switch the workspace; the read nobody pressed for goes on too.
    void view.emit('workspace.changed', lookAt('elsewhere'))
    for (let i = 0; i < 20; i++) await turn()
    assert.equal(reads.length, 3)
    reads[2]!.answer([partProject('a/one', 1), partProject('b/two', 1)])
    await back
    assert.equal(requestedLabel(), 'Review requested 2')

    // A new project that never arrived: the list is not complete, however fresh the rest is.
    const once = view.post('prs.reviewed', { account: 'dev', key: 'a/one' })
    await reading(reads, 4)
    void view.post('prs.part', { read: reads[3]!.read, start: { more: false }, projects: waiting('a/one', 'b/two', 'c/new') })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(shownGroups(), ['(1) one', '(1) two', '(…) new'])
    reads[3]!.fail('GitHub is unavailable')
    await once
    assert.deepEqual(shownGroups(), ['(1) one', '(1) two'])
    assert.equal(requestedLabel(), 'Review requested')
    await view.setVisible(false)
    const last = view.setVisible(true)
    await reading(reads, 5)
    reads[4]!.answer([partProject('a/one', 1)])
    await last
    assert.equal(requestedLabel(), 'Review requested 1')
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('a switch between two workspaces without an id is noticed, by name or by branch', async () => {
  const { host, now } = orderedHost({ focused: null, recent: [] })
  const view = await mount(sidebar, { host, locale: 'en' })
  const look = (displayName: string, branch: string) => view.emit('workspace.changed', { context: { displayName, branch, terminals: [] } })
  try {
    await look('one', 'main')
    now.order = { focused: 'example/web', recent: [] }
    await look('two', 'main')
    assert.equal(shownGroups()[0], '(4) web')
    now.order = { focused: 'example/docs', recent: [] }
    await look('two', 'topic')
    assert.equal(shownGroups()[0], '(3) docs')
  } finally {
    await view.unmount()
  }
})

test('an order that answers after two seconds does not move the drawn list; the next switch or showing sorts it', async () => {
  const sorted = ['(4) web', '(1) app', '(2) app', '(3) docs']
  for (const next of ['switch', 'showing'] as const) {
    let release!: () => void
    const wait = new Promise<void>(resolve => { release = resolve })
    const { frames, mounting } = mountPending(mockHost({ requests: {
      ...listRequests,
      'prs.cache': ({ slot }) => slot === 0 ? { account: 'dev', key: keys.review, page: orderPage, offset: 0 } : {},
      'prs.order': async () => { await wait; return { focused: 'example/web', recent: [] } }
    } }))
    try {
      const deadline = performance.now() + 4000
      while (!shownGroups().length && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
      assert.deepEqual(shownGroups(), natural)
      release()
      const view = await mounting
      // Orca tells every new panel where the person already is: no switch either.
      await view.emit('workspace.changed', lookAt('one'))
      assert.deepEqual(shownGroups(), natural)
      if (next === 'switch') await view.emit('workspace.changed', lookAt('two'))
      else {
        await view.setVisible(false)
        const hidden = frames.length
        await view.setVisible(true)
        for (const frame of frames.slice(hidden)) assert.deepEqual(groupsOf(JSON.parse(frame)), sorted)
      }
      assert.deepEqual(shownGroups(), sorted)
    } finally {
      release()
      await (await mounting).unmount()
    }
  }
})

test('a switch made while the sidebar opens is not lost, though the first event tells of it after the list is drawn', async () => {
  const { host, now } = orderedHost({ focused: 'alpha/app', recent: [] })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.equal(shownGroups()[0], '(1) app')
    now.order = { focused: 'example/web', recent: [] }
    await view.emit('workspace.changed', lookAt('two'))
    assert.deepEqual(shownGroups(), ['(4) web', '(1) app', '(2) app', '(3) docs'])
  } finally {
    await view.unmount()
  }
})

test('an order that answers after two seconds still counts while the sidebar is hidden', async () => {
  const { frames, mounting } = mountPending(mockHost({ requests: {
    ...listRequests,
    'prs.cache': ({ slot }) => slot === 0 ? { account: 'dev', key: keys.review, page: orderPage, offset: 0 } : {},
    'prs.order': async () => { await new Promise(resolve => setTimeout(resolve, 2300)); return { focused: 'example/web', recent: [] } }
  } }), undefined, false)
  const view = await mounting
  try {
    await view.setVisible(true)
    const lists = frames.map(frame => groupsOf(JSON.parse(frame))).filter(groups => groups.length)
    assert.ok(lists.length)
    for (const groups of lists) assert.equal(groups[0], '(4) web')
  } finally {
    await view.unmount()
  }
})

/** A repository's hide or Show button: the X has only a label, and Show's text is the same everywhere, so its tooltip tells them apart. */
const hideButton = (repo: string) => nodes(now(), 'IconButton').find(({ props }) => props.label === `Hide ${repo} from the sidebar`)
const showButton = (repo: string) => nodes(now(), 'Button').find(({ props }) => props.tooltip === `Show ${repo} in the sidebar`)
async function pressed(button: Node | undefined) {
  ;(button!.props.onPress as () => void)()
  for (let i = 0; i < 10; i++) await turn()
}
/** Hide ignores a second press within half a second. */
const halfSecond = () => new Promise(resolve => setTimeout(resolve, 520))
/** The hidden list's title, and its rows while it is open. */
function hiddenNow() {
  const list = nodes(now(), 'Collapsible').find(({ props }) => String(props.title).startsWith('Hidden repositories'))
  return list && [list.props.title, ...nodes(list, 'Text').map(({ props }) => props.children)]
}
const openHidden = () => (nodes(now(), 'Collapsible').find(({ props }) => String(props.title).startsWith('Hidden'))!.props.onChange as (open: boolean) => void)(true)
const repo = (key: string) => ({ key, name: key.split('/')[1]! })
const abc = ['a/ant', 'b/bee', 'c/cat'].map(key => partProject(key, 1))
/** The panel with one finished read of these projects. */
async function finished(projects = abc, options: { copies?: Record<string, unknown>; hidden?: { key: string; name: string }[]; searching?: Promise<void> } = {}) {
  const parts = partsHost(undefined, options.searching)
  if (options.hidden) await (parts.host.respond('storage.get', ({ key }: { key: string }) => ({ value: parts.host.data().storage[key] ?? (key === 'prs.hidden' ? options.hidden : null) })))
  const { mounting, frames, change } = mountPending(parts.host, options.copies)
  await reading(parts.reads, 1)
  parts.reads[0]!.answer(projects)
  return { ...parts, view: await mounting, frames, change }
}

test('a repository row has its count in a badge and, folded or not, an X that names the repository and hides only that one', async () => {
  const { view, host } = await finished()
  const folds = () => nodes(now(), 'Collapsible').filter(({ props }) => !String(props.title).startsWith('Hidden')).map(({ props }) => [props.title, props.open])
  try {
    const row = nodes(now(), 'Row').find(node => nodes(node, 'Badge').length && !nodes(node, 'ListItem').length && nodes(node, 'IconButton').length)!
    assert.deepEqual(nodes(row, 'Collapsible').map(({ props }) => [props.title, props.open, props.children]), [['ant', true, undefined]])
    assert.deepEqual(nodes(row, 'Badge').map(({ props }) => props.children), ['1'])
    assert.deepEqual(nodes(row, 'IconButton').map(({ props }) => [props.icon, props.label]), [['close', 'Hide a/ant from the sidebar']])
    await view.toggle({ type: 'Collapsible', label: 'ant' })
    await view.toggle({ type: 'Collapsible', label: 'bee' })
    assert.deepEqual(folds(), [['ant', false], ['bee', false], ['cat', true]])
    await pressed(hideButton('a/ant'))
    assert.deepEqual(folds(), [['bee', false], ['cat', true]])
    assert.deepEqual(host.data().storage['prs.hidden'], [{ key: 'a/ant', name: 'ant' }])
    assert.deepEqual(host.data().storage['prs.folded'], { 'a/ant': true, 'b/bee': true })
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    await view.unmount()
  }
})

test('a repository can be hidden while it is loading and after its list failed', async () => {
  const { view, reads } = await finished([{ ...abc[0]!, error: 'seeded failure' }, ...abc.slice(1)])
  try {
    await pressed(hideButton('a/ant'))
    assert.deepEqual(shownGroups(), ['(1) bee', '(1) cat'])
    void view.post('prs.reviewed', { account: 'dev', key: 'b/bee' })
    await reading(reads, 2)
    void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('b/bee', 'd/dog') })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(shownGroups(), ['(1) bee', '(…) dog'])
    await halfSecond()
    await pressed(hideButton('d/dog'))
    assert.deepEqual(shownGroups(), ['(1) bee'])
  } finally {
    for (const read of reads) read.answer(abc)
    await view.unmount()
  }
})

test('hiding a repository takes it out of every list, count and search at once without a new read', async () => {
  const searching = gate()
  const { view, reads, host, change } = await finished(abc, { searching: searching.wait })
  try {
    void choose(view, 'mine')
    await reading(reads, 2)
    reads[1]!.answer(abc)
    await view.settled()
    const labels = () => nodes(now(), 'Button').slice(0, 2).map(({ props }) => props.children)
    assert.deepEqual(labels(), ['Review requested 3', 'Mine 3'])
    const rest = groupTree('(1) cat')
    assert.equal(hiddenNow(), undefined)

    await pressed(hideButton('b/bee'))
    assert.deepEqual(labels(), ['Review requested 2', 'Mine 2'])
    assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
    assert.equal(groupTree('(1) cat'), rest)
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)'])
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
      change('Input', 'b/bee')
      await turn()
      assert.deepEqual(shownRows(), ['a/ant row 1', 'c/cat row 1'])
      mock.timers.tick(300)
      searching.open()
      await view.settled()
    } finally {
      mock.timers.reset()
    }
    assert.deepEqual(shownRows(), [])
    assert.deepEqual(nodes(now(), 'EmptyState').map(({ props }) => props.title), ['No matching pull requests'])
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)'])
    openHidden()
    assert.ok(showButton('b/bee'))
    await view.type({ type: 'Input' }, '', { replace: true })
    assert.equal(reads.length, 2)
    const review = choose(view, 'review')
    await reading(reads, 3)
    reads[2]!.answer(abc)
    await review
    assert.deepEqual(shownRows(), ['a/ant row 1', 'c/cat row 1'])
    assert.deepEqual(host.data().storage['prs.hidden'], [{ key: 'b/bee', name: 'bee' }])

    void view.press({ type: 'IconButton', label: 'Refresh' })
    await reading(reads, 4)
    assert.deepEqual(reads[3]!.hidden, ['b/bee'])
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('a repository hidden during a read stays away when its late rows and the whole answer arrive', async () => {
  const { view, reads, told } = await finished()
  try {
    void view.press({ type: 'IconButton', label: 'Refresh' })
    await reading(reads, 2)
    await pressed(hideButton('b/bee'))
    // The worker stops the running read's further requests for it.
    assert.deepEqual(told, [['b/bee']])
    const { read } = reads[1]!
    void view.post('prs.part', { read, start: { more: false }, projects: waiting('a/ant', 'b/bee', 'c/cat') })
    void view.post('prs.part', { read, projects: [partProject('b/bee', 2, 'late')] })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
    reads[1]!.answer(abc)
    await view.settled()
    assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
    assert.equal(requestedLabel(), 'Review requested 2')
    assert.equal(reads.length, 2)
  } finally {
    await view.unmount()
  }
})

test('"Previous" stays on the first rows after hiding a repository made the pages longer', async () => {
  const { view } = await finished([partProject('a/ant', 40), ...['b/bee', 'c/cat', 'd/dog', 'e/eel'].map(key => partProject(key, 1))])
  // The kit's own press would use the buttons drawn before Hide.
  const paging = (text: string) => pressed(nodes(now(), 'Button').find(({ props }) => props.children === text))
  const ants = () => shownRows().filter(row => row.startsWith('a/ant'))
  try {
    await paging('Next')
    assert.deepEqual([ants().length, ants()[0]], [16, 'a/ant row 17'])
    await pressed(hideButton('b/bee'))
    await paging('Previous')
    assert.deepEqual([ants().length, ants()[0]], [20, 'a/ant row 1'])
  } finally {
    await view.unmount()
  }
})

test('the second click of a double-click on Hide hides nothing more, while Show and a later Hide work', async () => {
  const { view, reads } = await finished()
  const press = (button: Node | undefined) => (button!.props.onPress as () => void)()
  try {
    press(hideButton('a/ant'))
    press(hideButton('b/bee'))
    assert.deepEqual(shownGroups(), ['(1) bee', '(1) cat'])
    openHidden()
    press(showButton('a/ant'))
    assert.deepEqual(shownGroups(), ['(…) ant', '(1) bee', '(1) cat'])
    await halfSecond()
    press(hideButton('b/bee'))
    assert.deepEqual(shownGroups(), ['(…) ant', '(1) cat'])
  } finally {
    for (const read of reads) read.answer(abc)
    await reading(reads, 2)
    reads[1]!.answer(abc)
    await view.unmount()
  }
})

test('hiding adds to a saved list that could not be read at the start, and replaces it only if it still cannot be read', async () => {
  for (const readable of [true, false]) {
    const { host, reads } = partsHost()
    const late = gate()
    let starting = true
    host.respond('storage.get', async ({ key }: { key: string }) => {
      if (key !== 'prs.hidden') return { value: host.data().storage[key] ?? null }
      if (!starting) await late.wait
      if (starting || !readable) throw new Error('storage unavailable')
      return { value: host.data().storage['prs.hidden'] ?? [repo('b/bee')] }
    })
    const { mounting } = mountPending(host)
    await reading(reads, 1)
    reads[0]!.answer(abc)
    const view = await mounting
    try {
      starting = false
      await pressed(hideButton('a/ant'))
      await halfSecond()
      await pressed(hideButton('c/cat'))
      assert.deepEqual(shownGroups(), ['(1) bee'])
      late.open()
      for (let i = 0; i < 20; i++) await turn()
      assert.deepEqual(host.callsOf('storage.set').at(-1), { key: 'prs.hidden', value: ['c/cat', 'a/ant', ...readable ? ['b/bee'] : []].map(repo) })
      if (readable) assert.deepEqual(shownGroups(), [])
    } finally {
      late.open()
      for (const read of reads) read.answer(abc)
      await view.unmount()
    }
  }
})

test('hiding the 101st repository shows the one hidden first again', async () => {
  const others = Array.from({ length: 99 }, (_, i) => repo(`other/repo${i}`))
  const { view, reads } = await finished(abc.slice(0, 2), { hidden: [...others, repo('c/cat')] })
  try {
    void pressed(hideButton('a/ant'))
    await reading(reads, 2)
    assert.deepEqual(shownGroups(), ['(1) bee', '(…) cat'])
    assert.deepEqual(hiddenNow(), ['Hidden repositories (100)'])
  } finally {
    for (const read of reads) read.answer(abc)
    await view.unmount()
  }
})

test('a repository shown again waits in its place while the others stay as they are, and only it is asked for', async () => {
  const { view, reads } = await finished()
  try {
    await pressed(hideButton('b/bee'))
    await halfSecond()
    await pressed(hideButton('a/ant'))
    assert.deepEqual(hiddenNow(), ['Hidden repositories (2)'])
    openHidden()
    assert.deepEqual(hiddenNow(), ['Hidden repositories (2)', 'ant', 'bee'])
    const rest = groupTree('(1) cat')

    void pressed(showButton('b/bee'))
    await reading(reads, 2)
    assert.deepEqual(shownGroups(), ['(…) bee', '(1) cat'])
    assert.equal(groupTree('(1) cat'), rest)
    assert.equal(requestedLabel(), 'Review requested')
    assert.deepEqual([reads[1]!.hidden, reads[1]!.missing], [['a/ant'], true])
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)', 'ant'])
    reads[1]!.answer(abc.slice(1))
    await view.settled()
    assert.deepEqual(shownGroups(), ['(1) bee', '(1) cat'])

    // The list folds again once the sidebar was closed or nothing is left in it.
    await view.setVisible(false)
    await view.setVisible(true)
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)'])
    openHidden()
    void pressed(showButton('a/ant'))
    await reading(reads, 3)
    assert.equal(hiddenNow(), undefined)
    assert.deepEqual(shownGroups(), ['(…) ant', '(1) bee', '(1) cat'])
    reads[2]!.answer(abc)
    await view.settled()
    await halfSecond()
    await pressed(hideButton('a/ant'))
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)'])
  } finally {
    for (const read of reads) read.answer(abc)
    await view.unmount()
  }
})

test('showing a repository during a refresh the person started keeps that refresh going for all', async () => {
  const { view, reads } = await finished()
  try {
    await pressed(hideButton('b/bee'))
    openHidden()
    void view.press({ type: 'IconButton', label: 'Refresh' })
    await reading(reads, 2)
    void pressed(showButton('b/bee'))
    await reading(reads, 3)
    assert.equal(reads[2]!.missing, false)
    assert.equal(nodes(now(), 'Spinner').length, 1)
    assert.deepEqual(shownRows(), [])
  } finally {
    for (const read of reads) read.answer(abc)
    await view.unmount()
  }
})

test('after a restart a hidden repository is never drawn, whether storage is fast or slow and with or without the copy', async () => {
  for (const copy of [[repo('b/bee')], [], null]) {
    for (const slow of [false, true]) {
      const { host, reads } = partsHost(abc)
      const saved = gate()
      host.respond('storage.get', async ({ key }: { key: string }) => {
        if (key !== 'prs.hidden') return { value: host.data().storage[key] ?? null }
        if (slow) await saved.wait
        return { value: [repo('b/bee')] }
      })
      const { firstFrame, frames, mounting } = mountPending(host, { 'prs.lastHidden': copy })
      try {
        await firstFrame
        assert.equal(frames[0]!.includes('Hidden repositories (1)'), !!copy?.length)
        for (let i = 0; i < 5; i++) await turn()
        saved.open()
        await reading(reads, 1)
        assert.deepEqual(reads[0]!.hidden, ['b/bee'])
        assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
        reads[0]!.answer(abc)
        const view = await mounting
        assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
        assert.ok(!frames.some(frame => frame.includes('b/bee')))
        assert.deepEqual(view.persisted.plugin['prs.lastHidden'], [repo('b/bee')])
      } finally {
        saved.open()
        for (const read of reads) read.answer(abc)
        await (await mounting).unmount()
      }
    }
  }
})

test('unreadable or damaged storage hides nothing, whatever the copy says', async () => {
  for (const broken of ['unreadable', 'damaged'] as const) {
    // The kept list was read while the repository was hidden.
    const { host, reads } = partsHost([abc[0]!, abc[2]!])
    host.respond('storage.get', ({ key }: { key: string }) => {
      if (broken === 'unreadable') throw new Error('storage unavailable')
      return { value: key === 'prs.hidden' ? { 'b/bee': true } : host.data().storage[key] ?? null }
    })
    const { mounting } = mountPending(host, { 'prs.lastHidden': [repo('b/bee')] })
    try {
      await reading(reads, 1)
      assert.deepEqual(reads[0]!.hidden, [], broken)
      assert.deepEqual(shownGroups(), ['(1) ant', '(…) bee', '(1) cat'], broken)
      reads[0]!.answer(abc)
      const view = await mounting
      assert.equal(hiddenNow(), undefined, broken)
      assert.deepEqual(shownGroups(), ['(1) ant', '(1) bee', '(1) cat'], broken)
      assert.deepEqual(view.errors, [])
    } finally {
      for (const read of reads) read.answer(abc)
      await (await mounting).unmount()
    }
  }
})

test('damaged entries of the hidden list are left out and the rest stay hidden', async () => {
  const { view } = await finished(abc, { hidden: [null, { key: 3, name: 'ant' }, { key: 'a/ant' }, repo('b/bee'), repo('b/bee')] as { key: string; name: string }[] })
  try {
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)'])
    assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
  } finally {
    await view.unmount()
  }
})

test('hiding and showing in another window is followed here and nothing is written back', async () => {
  const { view, reads, host } = await finished()
  const outside = async (value: { key: string; name: string }[]) => {
    void storage.set('prs.hidden', value)
    for (let i = 0; i < 10; i++) await turn()
  }
  try {
    await outside([repo('b/bee')])
    assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
    assert.equal(reads.length, 1)
    void outside([])
    await reading(reads, 2)
    assert.deepEqual(shownGroups(), ['(1) ant', '(…) bee', '(1) cat'])
    assert.equal(reads[1]!.missing, true)
    reads[1]!.answer(abc)
    await view.settled()
    assert.deepEqual(shownGroups(), ['(1) ant', '(1) bee', '(1) cat'])
    assert.equal(host.callsOf('storage.set').filter(write => (write as { key: string }).key === 'prs.hidden').length, 2)
  } finally {
    for (const read of reads) read.answer(abc)
    await view.unmount()
  }
})

test('another GitHub account keeps the hidden repositories', async () => {
  const { view, reads, now: state, host } = await finished()
  try {
    await pressed(hideButton('b/bee'))
    state.account = 'another'
    void view.press({ type: 'IconButton', label: 'Refresh' })
    await reading(reads, 2)
    assert.deepEqual(reads[1]!.hidden, ['b/bee'])
    reads[1]!.answer(abc)
    await view.settled()
    assert.deepEqual(shownGroups(), ['(1) ant', '(1) cat'])
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)'])
    assert.deepEqual(host.data().storage['prs.hidden'], [repo('b/bee')])
  } finally {
    await view.unmount()
  }
})

test('with every repository hidden the empty list says so and points to the list below', async () => {
  const { view, reads } = await finished(abc.slice(0, 1))
  try {
    await pressed(hideButton('a/ant'))
    const empty = () => nodes(now(), 'EmptyState').map(({ props }) => [props.title, props.description])
    assert.deepEqual(empty(), [['Every repository is hidden', 'Show one from Hidden repositories below.']])
    void choose(view, 'mine')
    await reading(reads, 2)
    reads[1]!.answer([])
    await view.settled()
    assert.equal(empty()[0]![0], 'Every repository is hidden')
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('of two repositories with one name only the pressed one is hidden, and the list below names the owners', async () => {
  const both = [partProject('alpha/app', 1), partProject('beta/app', 1)]
  const { view, reads } = await finished(both)
  try {
    await pressed(hideButton('alpha/app'))
    assert.deepEqual(shownRows(), ['beta/app row 1'])
    openHidden()
    assert.deepEqual(hiddenNow(), ['Hidden repositories (1)', 'app'])
    await halfSecond()
    await pressed(hideButton('beta/app'))
    assert.deepEqual(hiddenNow(), ['Hidden repositories (2)', 'beta/app', 'alpha/app'])
    void pressed(showButton('beta/app'))
    await reading(reads, 2)
    reads[1]!.answer(both.slice(1))
    await view.settled()
    void pressed(showButton('alpha/app'))
    await reading(reads, 3)
    // In its own place, before the other one.
    assert.deepEqual(shownGroups(), ['(…) app', '(1) app'])
  } finally {
    for (const read of reads) read.answer(both)
    await view.unmount()
  }
})


const sortTrigger = () => {
  const anchor = nodes(now(), 'Box').find(({ props }) => props.grow === true &&
    nodes(props.children, 'Button').some(({ props }) => ['expand', 'collapse'].includes(String(props.icon))))
  return anchor && { ...nodes(anchor, 'Button')[0]!, key: anchor.key }
}
const sortButton = () => ({ type: 'Button', text: String(sortTrigger()!.props.children) })

test('the sort grows towards the right edge of its wrapped line in each locale', async () => {
  for (const locale of ['en', 'ko', 'ja', 'zh', 'es', 'fr', 'pt']) {
    const { host } = countedHost()
    const view = await mount(sidebar, { host, locale })
    try {
      const row = () => nodes(now(), 'Row').find(item => nodes(item, 'IconButton').some(({ props }) => props.icon === 'filter'))
      assert.equal(row()?.props.wrap, true)
      const trigger = nodes(row(), 'Box').find(item => item.props.grow === true &&
        nodes(item, 'Button').some(({ props }) => props.icon === 'expand'))
      assert.equal(trigger?.props.justify, 'end', locale)
      await view.press(sortButton())
      const options = nodes(row(), 'Box').filter(item => item.props.width === '100%' &&
        nodes(item, 'Button').some(({ key }) => key === 'pick'))
      assert.equal(options.length, 3, locale)
      const widths = options.map(option => nodes(option.props.children, 'Box').find(({ key }) => key === 'choice')?.props.width)
      assert.ok(widths.every(width => typeof width === 'number' && width <= 200 && width === widths[0]), locale)
      for (const option of options) {
        assert.equal(option.props.justify, 'end', locale)
        const choice = nodes(option, 'Button')[0]!
        assert.equal(choice.props.children, choice.props.tooltip, locale)
      }
    } finally { await view.unmount() }
  }
})

async function chooseSort(view: Awaited<ReturnType<typeof mount>>, choice: RegExp) {
  await view.press(sortButton())
  await view.press(button(choice))
}
function chooseSortNow(choice: RegExp) {
  const open = sortTrigger()!.props.onPress as () => void
  open()
  pressNow(choice)
}

function drawnButtonPath(node: TreeSnapshot | string, label: string): string[] | undefined {
  if (typeof node === 'string') return
  if (node.type === 'Button' && node.children?.includes(label)) return [node.key ?? '']
  for (const child of node.children ?? []) {
    const tail = drawnButtonPath(child, label)
    if (tail) return [node.key ?? '', ...tail]
  }
}

test('the chosen sort keeps its Orca renderer keys when the list closes', async () => {
  const { host } = countedHost({ requests: {
    'prs.read': input => sortedAnswer(input, [partProject('a/one', 1)])
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  // The installed test kit returns the serialized tree with its array key prefixes.
  const drawn = view as typeof view & { drawnTree(): TreeSnapshot }
  const label = 'Oldest opened'
  try {
    await view.press(sortButton())
    const before = drawnButtonPath(drawn.drawnTree(), label)
    assert.ok(before)
    await view.press({ type: 'Button', text: label })
    assert.deepEqual(drawnButtonPath(drawn.drawnTree(), label), before)
  } finally { await view.unmount() }
})

test('the sort list is closed after reopening the panel', async () => {
  const { host } = countedHost()
  let view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.press(sortButton())
    assert.ok(view.find(button(/^Oldest opened$/)))
    const persisted = view.persisted
    await view.unmount()
    view = await mount(sidebar, { host, locale: 'en', persisted })
    assert.equal(view.find(button(/^Oldest opened$/)), null)
    await view.press(sortButton())
    await view.setVisible(false)
    await view.setVisible(true)
    assert.equal(view.find(button(/^Oldest opened$/)), null)
  } finally { await view.unmount() }
})

test('a long open sort choice fits without a scroll container and keeps the full tooltip', async () => {
  const name = '이번 주에 다시 살펴볼 결제 수단과 주문 확인 및 배송 안내 변경 순서'
  const { host } = countedHost({ storage: { 'prs.sort': { selected: 'order-long', made: [
    { id: 'order-long', name, sort: 'updated-desc' }
  ] } } })
  const view = await mount(sidebar, { host, locale: 'ko' })
  try {
    await view.press(sortButton())
    const row = nodes(now(), 'Box').find(({ key }) => key === 'active-sort')!
    const choice = nodes(row, 'Button')[0]!
    assert.equal(row.props.scroll, undefined)
    assert.equal(choice.props.children, '이번 주에 다시 살펴볼 결제…')
    assert.equal(choice.props.tooltip, name)
  } finally { await view.unmount() }
})

test('the compact sort shares the filter row and the picked button stays when choices close', async () => {
  const { host } = countedHost({ requests: {
    'prs.read': input => sortedAnswer(input, [partProject('a/one', 1)])
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const row = () => nodes(now(), 'Row').find(item => nodes(item, 'IconButton').some(({ props }) => props.icon === 'filter'))
  const oldest = button(/^Oldest opened$/)
  try {
    assert.ok(nodes(row(), 'Button').some(({ props }) => props.icon === 'expand'))
    await view.press(funnel)
    await view.press(sortButton())
    assert.equal(view.find(box), null)
    assert.ok(nodes(row(), 'Box').some(item => item.key === 'created-asc' && item.props.width === '100%' &&
      nodes(item, 'Button').some(choice => choice.props.children === 'Oldest opened')))
    await view.press(oldest)
    assert.equal(sortTrigger()?.key, 'created-asc')
    assert.equal(view.find(button(/^Recently updated$/)), null)
    await view.press(sortButton())
    await view.press(funnel)
    assert.equal(sortTrigger()?.props.icon, 'expand')
    assert.ok(view.find(box))
    await view.type(field(/^Title/), 'invoice')
    assert.equal(sortTrigger(), undefined)
  } finally { await view.unmount() }
})

test('every sort choice has its row and the checked choice keeps its full name and can close it', async () => {
  const name = 'Pull requests after release'
  const { host } = countedHost({ storage: { 'prs.sort': { selected: 'order-long', made: [
    { id: 'order-long', name, sort: 'updated-desc' }
  ] } } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.notEqual(sortTrigger()?.props.children, name)
    await view.press(sortButton())
    const rows = nodes(now(), 'Box').filter(({ props }) => props.width === '100%' &&
      nodes(props.children, 'Button').some(({ props }) => ['Recently updated', 'Least recently updated', 'Oldest opened', name].includes(String(props.children))))
    assert.deepEqual(rows.map(row => nodes(row, 'Button')[0]?.props.children),
      ['Recently updated', 'Least recently updated', 'Oldest opened', name])
    const checked = nodes(rows[3], 'Button')[0]!
    assert.equal(checked.props.icon, 'check')
    assert.notEqual(checked.props.disabled, true)
    const close = checked.props.onPress as () => void
    close()
    await view.settled()
    assert.equal(sortTrigger()?.key, rows[3]?.key)
    assert.equal(sortTrigger()?.props.icon, 'expand')
    assert.equal(view.find(button(/^Oldest opened$/)), null)
  } finally { await view.unmount() }
})

function sortedAnswer(input: { filters: Parameters<typeof searchOf>[0]; sort?: Parameters<typeof sortedListKey>[1] }, projects: PrProject[], warning: string | null = null) {
  return { ok: true as const, value: { account: 'dev', current: null, list: {
    [sortedListKey(searchOf(input.filters), input.sort ?? 'updated-desc')]: { at: Date.now(), projects, warning }
  } } }
}

test('sorting an empty unfiltered list does not tell the reader to change filters', async () => {
  const { host } = countedHost({ storage: { 'prs.filters': filtersOn() }, requests: {
    'prs.read': input => sortedAnswer(input, [])
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await chooseSort(view, /^Oldest opened$/)
    assert.ok(view.find({ type: 'EmptyState', text: /No open pull requests/ }))
  } finally { await view.unmount() }
})

test('a capped oldest-first list explains the cap in the displayed order', async () => {
  const { host } = countedHost({ requests: {
    'prs.read': input => sortedAnswer(input, [partProject('a/one', 1)], '\u2063i18n:prs.searchLimit')
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await chooseSort(view, /^Least recently updated$/)
    const warning = view.find({ type: 'Callout', text: /1,000/ })
    assert.ok(warning)
    assert.match(warning.text, /first 1,000/)
  } finally { await view.unmount() }
})

test('each effective filter or sort reads on first choice and revisit, regardless of the saved age', async () => {
  let at = Date.now()
  const cases = [
    filtersOn('requested'), filtersOn('requested', 'unapproved'), filtersOn('mine'), filtersOn(),
    ...([
      ['state', 'open'], ['state', 'closed'], ['state', 'merged'],
      ['draft', 'true'], ['draft', 'false'], ['label', 'ready'], ['title', 'upload']
    ] satisfies [PrFilter['terms'][number]['field'], string][]).map(([field, value]): PrFilter[] =>
      [{ id: 'own-probe', name: 'Probe', group: 'show', terms: [{ field, values: [value] }], on: true, kept: true }])
  ] satisfies PrFilter[][]
  const received: string[] = []
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': input => {
      received.push(`${input.sort ?? 'updated-desc'} ${searchOf(input.filters)}`)
      const reply = sortedAnswer(input, [partProject('a/one', 1, `answer${received.length}`)])
      for (const page of Object.values(reply.value.list)) page.at = at
      return reply
    }
  } }), locale: 'en' })
  const saveAndRead = async (key: string, value: Parameters<typeof storage.set>[1]) => {
    const before = received.length
    await storage.set(key, value)
    await view.settled()
    assert.equal(received.length, before + 1, JSON.stringify(value))
  }
  try {
    for (const filter of cases) {
      await saveAndRead('prs.filters', filter)
      // Move away and back while this response can still be used immediately.
      await saveAndRead('prs.filters', filtersOn('wip'))
      await saveAndRead('prs.filters', filter)
    }
    at -= 301_000
    for (const selected of ['updated-asc', 'created-asc', 'order-newest', 'updated-desc', 'updated-asc']) {
      await saveAndRead('prs.sort', { selected, made: [{ id: 'order-newest', name: 'Latest opened', sort: 'created-desc' }] })
    }
    assert.deepEqual(received.slice(-5).map(item => item.split(' ')[0]), ['updated-asc', 'created-asc', 'created-desc', 'updated-desc', 'updated-asc'])
  } finally {
    await view.unmount()
  }
})

test('sort selection reaches the worker and only the newest answer replaces the list', async () => {
  const reads: { sort?: string; answer: (projects: PrProject[]) => void }[] = []
  const { host } = countedHost({ requests: {
    'prs.read': input => new Promise(resolve => reads.push({
      sort: input.sort, answer: projects => resolve(sortedAnswer(input, projects))
    }))
  } })
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)])
  const view = await mounting
  try {
    chooseSortNow(/^Least recently updated$/)
    await reading(reads, 2)
    assert.equal(reads[1]!.sort, 'updated-asc')
    assert.deepEqual(shownRows(), ['a/one row 1'])
    chooseSortNow(/^Oldest opened$/)
    await reading(reads, 3)
    assert.equal(reads[2]!.sort, 'created-asc')
    reads[1]!.answer([partProject('x/late', 1)])
    await turn()
    assert.deepEqual(shownRows(), ['a/one row 1'])
    reads[2]!.answer([partProject('a/one', 2, 'new')])
    await view.settled()
    assert.deepEqual(shownRows(), ['a/one new 1', 'a/one new 2'])
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

const savedPair = [
  { id: 'order-a', name: 'Alpha', sort: 'updated-asc' },
  { id: 'order-b', name: 'Beta', sort: 'created-asc' }
]

test('a sort cached by the previous version draws and reaches the worker', async () => {
  const sorts: (string | undefined)[] = []
  const host = mockHost({ storage: { 'prs.sort': 'updated-asc' }, requests: {
    ...listRequests, 'prs.read': input => {
      sorts.push(input.sort)
      return sortedAnswer(input, [partProject('a/one', 1)])
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en', persisted: { plugin: { 'prs.lastSort': 'updated-asc' } } })
  try {
    assert.deepEqual(view.errors, [])
    assert.deepEqual(sorts, ['updated-asc'])
    assert.deepEqual(shownRows(), ['a/one row 1'])
  } finally { await view.unmount() }
})

test('selecting before saved orders arrive preserves the unseen orders', async () => {
  const held = gate()
  let value: unknown = { selected: 'order-a', made: savedPair }
  const { host } = countedHost({ results: {
    'storage.get': async ({ key }: { key: string }) => {
      if (key !== 'prs.sort') return { value: null }
      await held.wait
      return { value }
    },
    'storage.set': ({ key, value: saved }: { key: string; value: unknown }) => {
      if (key === 'prs.sort') value = saved
      return { ok: true }
    }
  } })
  const { firstFrame, mounting } = mountPending(host, { 'prs.lastSort': { selected: 'order-a', made: savedPair.slice(0, 1) } })
  try {
    await firstFrame
    chooseSortNow(/^Oldest opened$/)
    held.open()
    await (await mounting).settled()
    assert.deepEqual(value, { selected: 'created-asc', made: savedPair })
  } finally {
    held.open()
    await (await mounting).unmount()
  }
})

test('deleting an active order says what was removed in Korean and Undo restores its place', async () => {
  const reads: (string | undefined)[] = []
  const { host } = countedHost({ storage: { 'prs.sort': { selected: 'order-a', made: savedPair } }, requests: {
    'prs.read': input => {
      reads.push(input.sort)
      return sortedAnswer(input, [partProject('a/one', 1)])
    }
  } })
  const view = await mount(sidebar, { host, locale: 'ko' })
  try {
    await view.press({ type: 'IconButton', label: '필터' })
    await view.press({ type: 'IconButton', label: /Alpha/ })
    await view.press(button(/^정렬 삭제$/))
    assert.ok(view.find(says(/Alpha.*정렬을 삭제했어요/)))
    await view.press(button(/^실행 취소|되돌리기$/))
    assert.deepEqual(await storage.get('prs.sort'), { selected: 'order-a', made: savedPair })
    assert.deepEqual(reads, ['updated-asc', undefined, 'updated-asc'])
  } finally { await view.unmount() }
})

test('a choice read again says so at once, and projects that were empty are not named while it loads', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  const projects = [partProject('a/one', 2), partProject('b/two', 0), partProject('c/three', 0)]
  reads[0]!.answer(projects, Date.now() - 300_001)
  const view = await mounting
  const headings = () => nodes(now(), 'Collapsible').map(({ props }) => props.title)
  try {
    assert.deepEqual(headings(), ['one'])
    pressNow(/^Hide work/)
    await reading(reads, 2)
    void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('a/one', 'b/two', 'c/three') })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(headings(), ['one'])
    void view.post('prs.part', { read: reads[1]!.read, projects: [partProject('c/three', 1)] })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(headings(), ['one', 'three'])
    reads[1]!.answer(projects)
    for (let i = 0; i < 10; i++) await turn()

    pressNow(/^Hide work/)
    await reading(reads, 3)
    assert.deepEqual(shownRows(), ['a/one row 1', 'a/one row 2'])
    assert.equal(nodes(now(), 'Spinner').length, 1)
    reads[2]!.answer(projects)
    await view.settled()
    assert.equal(nodes(now(), 'Spinner').length, 0)

    // After an empty list every project is named: a blank panel would look finished.
    pressNow(/^Hide work/)
    await reading(reads, 4)
    reads[3]!.answer(waiting('a/one', 'b/two').map(({ loading: _, ...project }) => project), Date.now() - 300_001)
    for (let i = 0; i < 10; i++) await turn()
    pressNow(/^Mine/)
    await reading(reads, 5)
    void view.post('prs.part', { read: reads[4]!.read, start: { more: false }, projects: waiting('a/one', 'b/two') })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(headings(), ['one', 'two'])
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('a recent list for the chosen filter wins over the list on screen and is replaced only at completion', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)])
  const view = await mounting
  try {
    pressNow(/^Hide work/)
    await reading(reads, 2)
    reads[1]!.answer([partProject('b/two', 1)])
    await view.settled()

    pressNow(/^Hide work/)
    assert.deepEqual(shownRows(), ['a/one row 1'])
    await reading(reads, 3)
    assert.equal(nodes(now(), 'Spinner').length, 1)
    assert.equal(reads[2]!.missing, false)
    void view.post('prs.part', { read: reads[2]!.read, start: { more: false }, projects: waiting('a/one') })
    void view.post('prs.part', { read: reads[2]!.read, projects: [partProject('a/one', 2, 'partial')] })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(shownRows(), ['a/one row 1'])
    reads[2]!.answer([partProject('a/one', 2, 'new')])
    await view.settled()
    assert.deepEqual(shownRows(), ['a/one new 1', 'a/one new 2'])
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('a recent list for another filter stays during the new read and leaves on failure', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)])
  const view = await mounting
  try {
    pressNow(/^Hide work/)
    await reading(reads, 2)
    assert.deepEqual(shownRows(), ['a/one row 1'])
    assert.equal(nodes(now(), 'Spinner').length, 1)
    reads[1]!.fail('offline')
    await view.settled()
    assert.deepEqual(shownRows(), [])
    assert.equal(nodes(now(), 'Spinner').length, 0)
    assert.ok(view.find({ type: 'Callout', text: /offline/ }))
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('when both filter lists are old, loading rows cover the chosen one until the answer, and it comes back after a failure', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  const old = Date.now() - 300_001
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)], old)
  const view = await mounting
  try {
    pressNow(/^Hide work/)
    await reading(reads, 2)
    reads[1]!.answer([partProject('b/two', 1)], old)
    await view.settled()

    pressNow(/^Hide work/)
    await reading(reads, 3)
    assert.deepEqual(shownRows(), [])
    assert.equal(nodes(now(), 'ListItem').length, 1)
    assert.equal(reads[2]!.missing, false)
    reads[2]!.fail('offline')
    await view.settled()
    assert.deepEqual(shownRows(), ['a/one row 1'])
    assert.ok(view.find({ type: 'Callout', text: /offline/ }))
    pressNow(/^Hide work/)
    await reading(reads, 4)
    assert.deepEqual(shownRows(), [])
    reads[3]!.answer([partProject('b/two', 1, 'new')])
    await view.settled()
    assert.deepEqual(shownRows(), ['b/two new 1'])
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('the complete filter reply keeps the surviving row key, filter controls and typed search', async () => {
  const { host, reads, opened } = partsHost()
  const { mounting, change } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('b/two', 1)])
  const view = await mounting
  try {
    await view.press(funnel)
    const row = nodes(now(), 'ListItem').find(node => node.key === 'b/two#1')
    assert.ok(row)
    pressNow(/^Hide work/)
    await reading(reads, 2)
    void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('a/one', 'b/two') })
    void view.post('prs.part', { read: reads[1]!.read, projects: [partProject('a/one', 1)] })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(shownRows(), ['b/two row 1'])
    reads[1]!.answer([partProject('a/one', 1), partProject('b/two', 1)])
    await view.settled()
    assert.deepEqual(shownRows(), ['a/one row 1', 'b/two row 1'])
    assert.equal(nodes(now(), 'ListItem').find(node => node.key === row.key)?.key, 'b/two#1')
    await pressed(row)
    assert.deepEqual(opened, ['b/two#1'])
    assert.ok(view.find(box))

    pressNow(/^Hide work/)
    await reading(reads, 3)
    change('Input', 'checkout', 'Title, number')
    reads[2]!.answer([partProject('b/two', 1)])
    await view.settled()
    assert.equal(view.valueOf({ type: 'Input', label: /Title, number/ }), 'checkout')
    assert.ok(view.find(box))
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('the kept list uses its own count, folding and hiding, and group paging waits', async () => {
  const { host, reads, told } = partsHost()
  const { mounting, change } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([{ ...partProject('a/one', 2), next: 'after' }], Date.now(), true)
  const view = await mounting
  try {
    pressNow(/^Review requested/)
    await reading(reads, 2)
    assert.equal(nodes(now(), 'Badge')[0]?.props.children, '2')
    await pressed(nodes(now(), 'Button').find(node => node.props.children === 'Load more'))
    await pressed(nodes(now(), 'Button').find(node => node.props.children === 'Reading pull requests…'))
    assert.equal(reads.length, 2)
    change('Collapsible', false, 'one')
    assert.deepEqual(shownRows(), [])
    change('Collapsible', true, 'one')
    assert.deepEqual(shownRows(), ['a/one row 1', 'a/one row 2'])
    await pressed(nodes(now(), 'IconButton').find(node => String(node.props.label).includes('a/one')))
    assert.deepEqual(told.at(-1), ['a/one'])
    reads[1]!.answer([partProject('a/one', 2), partProject('b/two', 1)])
    await view.settled()
    change('Collapsible', true, 'two')
    assert.deepEqual(shownRows(), ['b/two row 1'])
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('pressing Refresh immediately masks recent rows, then commits the full reply or restores the list', async () => {
  const { host, reads, now: state } = partsHost()
  const { mounting } = mountPending(host)
  const old = [partProject('a/one', 22)]
  await reading(reads, 1)
  reads[0]!.answer(old)
  const view = await mounting
  const refresh = () => view.press({ type: 'IconButton', label: 'Refresh' })
  const rowKeys = () => nodes(now(), 'ListItem').map(row => row.key)
  const account = gate()
  try {
    await pressed(nodes(now(), 'Button').find(({ props }) => props.children === 'Next'))
    assert.deepEqual(shownRows(), ['a/one row 21', 'a/one row 22'])

    state.hold = account.wait
    const fail = refresh()
    await turn()
    assert.deepEqual(shownRows(), [])
    assert.deepEqual(rowKeys(), ['a/one#21', 'a/one#22'])
    assert.equal(reads.length, 1)
    account.open()
    await reading(reads, 2)
    void view.post('prs.part', { read: reads[1]!.read, start: { more: false }, projects: waiting('a/one') })
    void view.post('prs.part', { read: reads[1]!.read, projects: [partProject('a/one', 22, 'partial')] })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(shownRows(), [])
    reads[1]!.fail('GitHub is unavailable')
    await fail
    assert.deepEqual(shownRows(), ['a/one row 21', 'a/one row 22'])
    assert.ok(view.find({ type: 'Callout', text: /GitHub is unavailable/ }))

    const cancelled = refresh()
    await reading(reads, 3)
    const hidden = view.setVisible(false)
    await turn()
    reads[2]!.answer([partProject('a/one', 22, 'cancelled')])
    await hidden
    await cancelled
    await view.setVisible(true)
    assert.deepEqual(shownRows(), ['a/one row 21', 'a/one row 22'])

    const success = refresh()
    await reading(reads, 4)
    reads[3]!.answer([partProject('a/one', 22, 'new')])
    await success
    assert.deepEqual(shownRows(), ['a/one new 21', 'a/one new 22'])
    assert.deepEqual(rowKeys(), ['a/one#21', 'a/one#22'])
  } finally {
    account.open()
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('an empty list is not kept for another filter, nor one that grew old while the sidebar was hidden', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([])
  const view = await mounting
  const time = Date.now
  let later = 0
  const clock = mock.method(Date, 'now', () => time() + later)
  try {
    pressNow(/^Hide work/)
    await reading(reads, 2)
    assert.equal(nodes(now(), 'EmptyState').length, 0)
    assert.equal(nodes(now(), 'ListItem').length, 4)
    reads[1]!.answer([partProject('a/one', 1)])
    await view.settled()

    pressNow(/^Mine/)
    await reading(reads, 3)
    assert.deepEqual(shownRows(), ['a/one row 1'])
    const hidden = view.setVisible(false)
    await turn()
    reads[2]!.answer([])
    await hidden
    later = 300_001
    void view.setVisible(true)
    await reading(reads, 4)
    assert.deepEqual(shownRows(), [])
    reads[3]!.answer([partProject('b/two', 1)])
    await view.settled()
    assert.deepEqual(shownRows(), ['b/two row 1'])
  } finally {
    clock.mock.restore()
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('reopening during a filter change covers the chosen cached list when both lists have grown old', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)], Date.now() - 300_001)
  const view = await mounting
  const time = Date.now
  let later = 0
  const clock = mock.method(Date, 'now', () => time() + later)
  try {
    pressNow(/^Hide work/)
    await reading(reads, 2)
    reads[1]!.answer([partProject('b/two', 1)])
    await view.settled()
    pressNow(/^Hide work/)
    await reading(reads, 3)
    assert.deepEqual(shownRows(), ['b/two row 1'])

    const hidden = view.setVisible(false)
    await turn()
    reads[2]!.answer([])
    await hidden
    later = 300_001
    void view.setVisible(true)
    await reading(reads, 4)
    assert.deepEqual(shownRows(), [])
    assert.equal(nodes(now(), 'ListItem').length, 1)
    reads[3]!.fail('offline')
    await view.settled()
    assert.deepEqual(shownRows(), ['a/one row 1'])
  } finally {
    clock.mock.restore()
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('hiding the last repository of the kept list shows loading until the selected filter finishes', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)])
  const view = await mounting
  try {
    pressNow(/^Hide work/)
    await reading(reads, 2)
    assert.deepEqual(shownRows(), ['a/one row 1'])
    await pressed(nodes(now(), 'IconButton').find(node => String(node.props.label).includes('a/one')))
    assert.equal(nodes(now(), 'EmptyState').length, 0)
    assert.equal(nodes(now(), 'ListItem').length, 4)
    reads[1]!.answer([partProject('b/two', 1)])
    await view.settled()
    assert.deepEqual(shownRows(), ['b/two row 1'])
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('pressing Refresh on folded projects draws their headings as loading, not rows that never come', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)])
  const view = await mounting
  try {
    void choose(view, 'everything')
    await reading(reads, 2)
    reads[1]!.answer([partProject('a/one', 1)])
    await view.settled()
    assert.equal(nodes(now(), 'ListItem').length, 0)
    void view.press({ type: 'IconButton', label: 'Refresh' })
    await reading(reads, 3)
    assert.equal(nodes(now(), 'Skeleton').length, 1)
    assert.equal(nodes(now(), 'ListItem').length, 0)
  } finally {
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})

test('rows on screen stay until the answer when they turn five minutes old or a review is posted during the read', async () => {
  const { host, reads } = partsHost()
  const { mounting } = mountPending(host)
  await reading(reads, 1)
  reads[0]!.answer([partProject('a/one', 1)])
  const view = await mounting
  const time = Date.now
  let later = 0
  const clock = mock.method(Date, 'now', () => time() + later)
  try {
    // Another choice's list, kept.
    pressNow(/^Hide work/)
    await reading(reads, 2)
    later = 300_001
    assert.deepEqual(shownRows(), ['a/one row 1'])
    reads[1]!.answer([partProject('b/two', 1)], Date.now())
    await view.settled()
    assert.deepEqual(shownRows(), ['b/two row 1'])

    // The chosen list itself.
    pressNow(/^Mine/)
    await reading(reads, 3)
    reads[2]!.answer([partProject('c/three', 1)], Date.now())
    await view.settled()
    pressNow(/^Mine/)
    await reading(reads, 4)
    later = 600_002
    assert.deepEqual(shownRows(), ['b/two row 1'])
    reads[3]!.answer([partProject('b/two', 1)], Date.now())
    await view.settled()

    pressNow(/^Hide work/)
    await reading(reads, 5)
    void view.post('prs.reviewed', { account: 'dev', key: 'b/two' })
    for (let i = 0; i < 5; i++) await turn()
    assert.deepEqual(shownRows(), ['b/two row 1'])
  } finally {
    clock.mock.restore()
    for (const read of reads) read.answer([])
    await turn()
    for (const read of reads) read.answer([])
    await view.unmount()
  }
})
