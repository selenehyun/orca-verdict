import { storage, type PrView } from 'orca'
import { assert, mockHost, mount, mountWorker, test, type MockHost, type TreeSnapshot } from 'orca/testing'
import * as sidebar from './sidebar-prs'
import scenarios, { listRequests, seeded } from './sidebar-prs.check.ts'

type Drawn = { type: string; props: { title?: string; value?: string; checked?: boolean; children?: unknown; onChange(value: string | boolean): void } }
function drawn(node: unknown, type: string, title: string): Drawn | undefined {
  if (Array.isArray(node)) return node.map(child => drawn(child, type, title)).find(Boolean)
  if (!node || typeof node !== 'object') return
  const element = node as Drawn
  return element.type === type && (element.props.title ?? '').includes(title) ? element : drawn(element.props?.children, type, title)
}

/** Mounts the panel while a host answer is still pending. The first frame must come without it. */
function mountPending(host: MockHost, copies?: Record<string, unknown>) {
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
  }, { host, locale: 'en', persisted: { plugin: copies } })
  // The kit's acts and `mount` resolve only once every answer is in, so reach the drawn controls directly.
  const change = (type: string, value: string | boolean, title = '') => drawn(node, type, title)!.props.onChange(value)
  return { firstFrame, frames, mounting, change }
}

test('filters grouped pull requests, switches tabs and opens a row through the bridge', async () => {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], requests: {
    ...listRequests,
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
    const tabs = { type: 'Tabs' }
    const search = { type: 'Input' }
    const retry = { type: 'ListItem', text: /Retry only failed uploads/ }
    assert.equal(view.valueOf(tabs), 'review')
    assert.ok(view.find(retry))
    assert.ok(view.find({ type: 'Collapsible', label: /infrastructure-release-coordination-and-service-observability/ }))
    assert.ok(view.find({ type: 'ListItem', text: /paused for a maintenance window/ }))
    await view.type(search, 'billing')
    assert.equal(view.find(retry), null)
    assert.ok(view.find({ type: 'ListItem', text: /Handle expired payment methods/ }))
    await view.type(search, '#311', { replace: true })
    assert.ok(view.findAll({ type: 'Image' }).some(image => image.props.alt === 'Checks failed'))
    assert.equal(view.find({ type: 'Badge' }), null)
    await view.press({ type: 'ListItem', text: /Move checkout totals/ })
    assert.equal(view.find({ type: 'ListItem', text: /Move checkout totals/ })?.props.current, true)
    await view.type(search, '', { replace: true })
    await view.select(tabs, 'mine')
    assert.ok(view.find({ type: 'EmptyState', text: /no open pull requests/i }))
    await view.press({ type: 'Button', text: 'Show all pull requests' })
    assert.equal(view.valueOf(tabs), 'all')
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    view.unmount()
  }
})

test('shows a sign-in failure or a partial list alongside its unreadable project', async () => {
  const review = seeded.value.list.review!
  const partial = { ok: true as const, value: { ...seeded.value, list: { review: {
    ...review, projects: [...review.projects, { key: 'example/denied', name: 'Denied', rows: [], count: 0, next: null, error: 'Access denied' }]
  } } } }
  for (const [requests, expected] of [[scenarios.signedOut.requests, /gh auth login/], [{ ...listRequests, 'prs.read': partial }, /Access denied/]] as const) {
    const view = await mount(sidebar, { host: mockHost({ capabilities: ['workspace:read', 'storage:own'], requests }), locale: 'en' })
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
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], requests: {
    ...listRequests,
    'prs.read': async ({ tab }) => {
      if (tab === 'review' && ++reviewReads > 1) {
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

test('loads only the chosen tab when initially hidden, and rechecks the account when shown again', async () => {
  let account = 'dev'
  const reads: string[] = []
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], requests: {
    ...listRequests,
    'prs.account': () => ({ ok: true, value: account }),
    'prs.read': ({ tab }) => {
      reads.push(tab)
      return account === 'dev' ? seeded : { ok: true, value: { account, list: {}, current: null } }
    }
  } })
  const view = await mount(sidebar, { host, locale: 'en', visible: false })
  try {
    assert.deepEqual(reads, [])
    await view.setVisible(true)
    assert.deepEqual(reads, ['review'])
    await view.select({ type: 'Tabs' }, 'mine')
    assert.deepEqual(reads, ['review', 'mine'])
    await view.setVisible(false)
    account = 'another'
    await view.setVisible(true)
    assert.equal(view.find({ type: 'Tab', label: /To review 4/ }), null)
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
  const value = { ...seeded.value, list: { review: { ...seeded.value.list.review, projects } } }
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], requests: {
    ...listRequests, 'prs.kept': { ok: true, value }, 'prs.read': { ok: true, value }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.equal(view.findAll({ type: 'Collapsible' }).length, 50)
    assert.equal(view.findAll({ type: 'ListItem' }).length, 50)
    await view.type({ type: 'Input' }, 'Shared PR')
    assert.equal(view.findAll({ type: 'ListItem' }).length, 50)
    assert.ok(view.find({ type: 'Collapsible', label: '(20) Project 49' }))
    assert.deepEqual([...view.refusals, ...view.errors], [])
  } finally {
    view.unmount()
  }
})

test('keeps the display name in search through successive PR pages', async () => {
  const project = { ...seeded.value.list.review.projects[0]!, name: 'Display name', count: 3, next: 'first' }
  const value = { ...seeded.value, list: { review: { ...seeded.value.list.review, projects: [project] } } }
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], requests: {
    ...listRequests,
    'prs.read': { ok: true, value },
    'prs.more': ({ after }) => ({ ok: true, value: {
      ...project, name: project.key, next: after === 'first' ? 'second' : null,
      rows: [{ ...project.rows[0]!, number: after === 'first' ? 319 : 320, title: after === 'first' ? 'Next result' : 'Last result' }]
    } })
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  try {
    await view.type({ type: 'Input' }, 'Display name')
    for (const title of ['Next result', 'Last result']) {
      await view.press({ type: 'Button', text: 'Load more' })
      assert.ok(view.find({ type: 'Collapsible', label: /Display name/ }))
      assert.ok(view.find({ type: 'ListItem', text: new RegExp(title) }))
    }
  } finally {
    view.unmount()
  }
})

test('updates the selected PR when leaving and returning to its workspace with a loaded list', async () => {
  const id = seeded.value.current
  let current: string | null = id
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], requests: {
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

test('switches back to a fresh tab without re-reading its list', async () => {
  const reads: string[] = []
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': input => { reads.push(input.tab); return listRequests['prs.read'](input) }
  } }), locale: 'en' })
  try {
    await view.select({ type: 'Tabs' }, 'mine')
    await view.select({ type: 'Tabs' }, 'review')
    assert.deepEqual(reads, ['review', 'mine'])
    assert.ok(view.find({ type: 'ListItem', text: /Retry only failed uploads/ }))
  } finally {
    await view.unmount()
  }
})

test('keeps the tab tree during visibility, workspace and manual refreshes and reconciles the returned rows by key', async () => {
  const base = seeded.value.list.review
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
      return { ok: true, value: { account, current: seeded.value.current, list: {
        review: { ...base, at, projects: account === 'dev' ? [{ ...base.projects[0]!, rows }, ...base.projects.slice(1)] : [] }
      } } }
    }
  } }), locale: 'en' })
  const tabs = () => (view.tree() as TreeSnapshot).children?.find(node => typeof node !== 'string' && node.type === 'Tabs')
  const refresh = () => view.press({ type: 'IconButton', label: 'Refresh' })
  const workspace = () => view.emit('workspace.changed', {
    context: { workspaceId: 'workspace', displayName: 'Workspace', branch: 'main', terminals: [] }
  })
  let release = () => {}
  try {
    const initial = tabs()
    assert.ok(initial)
    await view.setVisible(false)
    for (const trigger of [() => view.setVisible(true), workspace, refresh]) {
      checking = new Promise<void>(resolve => { release = resolve })
      const started = new Promise<void>(resolve => { checkStarted = resolve })
      const pending = trigger()
      await started
      assert.deepEqual(tabs(), initial)
      assert.equal(view.find({ type: 'Skeleton' }), null)
      assert.equal(view.find({ type: 'Callout' }), null)
      release()
      await pending
      assert.deepEqual(tabs(), initial)
    }

    at = Date.now() - 301_000
    await refresh()
    reading = new Promise<void>(resolve => { release = resolve })
    const started = new Promise<void>(resolve => { readStarted = resolve })
    const pending = workspace()
    await started
    assert.deepEqual(tabs(), initial)
    assert.equal(view.find({ type: 'Callout' }), null)
    failure = 'GitHub is unavailable'
    release()
    await pending
    assert.deepEqual(tabs(), initial)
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

    const after = tabs()
    at += 1000
    await refresh()
    assert.deepEqual(tabs(), after)
    assert.ok(view.findAll({ type: 'RelativeTime' }).some(time => time.props.at === at))

    await view.setVisible(false)
    account = 'another'
    rows = []
    await view.setVisible(true)
    assert.equal(view.find({ type: 'ListItem' }), null)
    assert.equal(view.find({ type: 'Tab', label: /To review 4/ }), null)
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

test('two tab switches during manual prs.read ignore the late result and leave the original rows visible', async () => {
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
      if (input.tab === 'review' && delayed) {
        start()
        await wait
        return { ...seeded, value: { ...seeded.value, list: { review: { ...seeded.value.list.review, projects: [] } } } }
      }
      if (input.tab === 'mine') mineStarted()
      return listRequests['prs.read'](input)
    }
  } }), locale: 'en' })
  const tabTree = () => (view.tree() as TreeSnapshot).children?.find(node => typeof node !== 'string' && node.type === 'Tabs')
  try {
    const original = tabTree()
    delayed = true
    const click = view.press({ type: 'IconButton', label: 'Refresh' })
    await started
    assert.deepEqual(tabTree(), original)
    assert.equal(view.find({ type: 'Skeleton' }), null)
    assert.equal(view.find({ type: 'Callout' }), null)
    const toMine = view.select({ type: 'Tabs' }, 'mine')
    await mine
    const toReview = view.select({ type: 'Tabs' }, 'review')
    release()
    await Promise.all([click, toMine, toReview])
    assert.equal(view.valueOf({ type: 'Tabs' }), 'review')
    assert.ok(view.find({ type: 'Tab', label: /To review 4/ }))
    assert.ok(view.find({ type: 'ListItem', text: /Retry only failed uploads/ }))
  } finally {
    release()
    await view.unmount()
  }
})

test('cold open groups have non-interactive PR rows and one loading label, while All has headings only', async () => {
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
    'prs.cache': async ({ tab }) => {
      await cacheWait
      return tab === 'review' ? { account: 'dev', page: seeded.value.list.review, offset: 0 } : {}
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

test('a tab press or search before the saved view arrives wins, and the untouched field is restored', async () => {
  for (const slow of ['storage', 'worker'] as const) {
    for (const [saved, act, expected] of [
      [{ tab: 'mine', search: 'billing' }, ['Tabs', 'all'], { tab: 'all', search: 'billing' }],
      [{ tab: 'mine', search: 'old' }, ['Input', 'billing'], { tab: 'mine', search: 'billing' }]
    ] as const) {
      let release!: () => void
      const wait = new Promise<void>(resolve => { release = resolve })
      let kept: PrView | undefined
      const { firstFrame, frames, mounting, change } = mountPending(mockHost({
        requests: {
          ...listRequests,
          'prs.cache': async ({ tab, view }) => {
            if (view) { kept = view; return {} }
            if (slow === 'worker') await wait
            return tab ? {} : { view: { ...saved, offsets: {}, groups: {} } }
          }
        },
        ...(slow === 'storage' && { results: { 'storage.get': async () => { await wait; return { value: {} } } } })
      }))
      try {
        await firstFrame
        change(act[0], act[1])
        assert.match(frames.at(-1)!, /Reading pull requests/)
        release()
        const view = await mounting
        assert.equal(view.valueOf({ type: 'Tabs' }), expected.tab)
        assert.equal(view.valueOf({ type: 'Input' }), expected.search)
        assert.deepEqual({ tab: kept?.tab, search: kept?.search }, expected)
      } finally {
        release()
        await (await mounting).unmount()
      }
    }
  }
})

test('folds changed in another window are kept, and a fold made during the re-read is not undone', async () => {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], requests: listRequests })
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
      const page = response.value.list.review
      if (turn !== 3 || !page) return response
      return { ...response, value: { ...response.value, list: { review: { ...page, projects: page.projects.map(project => ({
        ...project, rows: project.rows.map(pr => ({ ...pr, title: 'Updated after review' }))
      })) } } } }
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
      const page = response.value.list.review
      // Bound the fixture if a regression causes a retry loop.
      if (!page || !failing || ++reads > 3) return response
      return { ...response, value: { ...response.value, list: { review: {
        ...page, stale: true, projects: page.projects.map((project, i) =>
          i === 0 ? { ...project, error: 'Remote unavailable' } : project)
      } } } }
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

const assigned = { type: 'Checkbox', label: 'Only PRs assigned to me' }
const unrequested = { type: 'ListItem', text: /Show upload progress/ }
const requested = [/Retry only failed uploads/, /Move checkout totals/, /Handle expired payment methods/, /paused for a maintenance window/]

test('the review tab starts with assigned PRs only, adds the others when unchecked and remembers that', async () => {
  const reads: string[] = []
  const host = mockHost({ requests: {
    ...listRequests,
    'prs.read': input => { reads.push(input.tab); return listRequests['prs.read'](input) }
  } })
  let view = await mount(sidebar, { host, locale: 'en' })
  try {
    assert.equal(view.valueOf(assigned), true)
    assert.equal(view.find(unrequested), null)
    assert.ok(view.find({ type: 'Tab', label: 'To review 4' }))
    await view.toggle(assigned)
    assert.ok(view.find(unrequested))
    for (const text of requested) assert.ok(view.find({ type: 'ListItem', text }))
    assert.ok(view.find({ type: 'Tab', label: 'To review 5' }))
    await view.type({ type: 'Input' }, 'upload progress')
    assert.equal(view.findAll({ type: 'ListItem' }).length, 1)
    await view.type({ type: 'Input' }, '', { replace: true })
    await view.select({ type: 'Tabs' }, 'mine')
    assert.equal(view.find(assigned), null)
    await view.unmount()

    view = await mount(sidebar, { host, locale: 'en' })
    assert.equal(view.valueOf(assigned), false)
    assert.ok(view.find(unrequested))
    assert.deepEqual(reads, ['review', 'needsReview', 'mine', 'needsReview'])
    assert.deepEqual([...view.refusals, ...view.errors, ...view.warnings], [])
  } finally {
    await view.unmount()
  }
})

test('the checkbox works during a cold read, and neither a late answer nor a switch back disturbs the shown list', async () => {
  let release!: () => void
  let start!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const started = new Promise<void>(resolve => { start = resolve })
  const reads: string[] = []
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': async input => {
      reads.push(input.tab)
      if (input.tab === 'needsReview' && reads.length === 2) { start(); await wait }
      return listRequests['prs.read'](input)
    }
  } }), locale: 'en' })
  const tabTree = () => (view.tree() as TreeSnapshot).children?.find(node => typeof node !== 'string' && node.type === 'Tabs')
  try {
    const original = tabTree()
    const off = view.toggle(assigned)
    await started
    // The read starts before the panel redraws.
    await new Promise<void>(resolve => setImmediate(() => resolve()))
    assert.ok(view.find({ type: 'Skeleton' }))
    assert.equal(view.find(unrequested), null)
    assert.equal(view.valueOf(assigned), false)
    const on = view.toggle(assigned)
    release()
    await Promise.all([off, on])
    assert.deepEqual(tabTree(), original)
    await view.toggle(assigned)
    assert.ok(view.find(unrequested))
    await view.toggle(assigned)
    assert.deepEqual(tabTree(), original)
    assert.deepEqual(reads, ['review', 'needsReview', 'needsReview'])
  } finally {
    release()
    await view.unmount()
  }
})

test('each checkbox state keeps its own page and load-more error', async () => {
  const page = (offset: number, next: string | null) => {
    const base = seeded.value.list.review
    const rows = Array.from({ length: 20 }, (_, i) => ({ number: offset + i, title: `Seed ${offset + i}`, author: 'mina' }))
    return { ...base, projects: [{ key: 'example/app', name: 'App', count: 40, next, error: null, rows }] }
  }
  const more: string[] = []
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': ({ tab }) => ({ ok: true, value: { account: 'dev', current: null, list: { [tab]: page(tab === 'review' ? 100 : 200, 'next') } } }),
    'prs.more': ({ tab }) => {
      more.push(tab)
      return tab === 'review' ? { ok: false, error: 'No more today' } : { ok: true, value: page(220, null).projects[0]! }
    }
  } }), locale: 'en' })
  const first = () => view.findAll({ type: 'ListItem' })[0]?.text
  try {
    await view.press({ type: 'Button', text: 'Load more' })
    assert.ok(view.find({ type: 'Callout', text: /No more today/ }))
    await view.toggle(assigned)
    assert.equal(view.find({ type: 'Callout' }), null)
    await view.press({ type: 'Button', text: 'Load more' })
    assert.match(first()!, /Seed 220/)
    await view.toggle(assigned)
    assert.match(first()!, /Seed 100/)
    await view.toggle(assigned)
    assert.match(first()!, /Seed 220/)
    assert.deepEqual(more, ['review', 'needsReview'])
  } finally {
    await view.unmount()
  }
})

test('an empty review tab keeps the checkbox and offers all PRs only once it is unchecked', async () => {
  const view = await mount(sidebar, { host: mockHost({ requests: {
    ...listRequests,
    'prs.read': ({ tab }) => ({ ok: true, value: { account: 'dev', current: null, list: { [tab]: { ...seeded.value.list.review, projects: [] } } } })
  } }), locale: 'en' })
  const showAll = { type: 'Button', text: 'Show all pull requests' }
  try {
    assert.ok(view.find({ type: 'EmptyState', text: /No reviews waiting for you/ }))
    assert.equal(view.find(showAll), null)
    await view.toggle(assigned)
    assert.ok(view.find({ type: 'EmptyState', text: /No pull requests need a review/ }))
    assert.ok(view.find(showAll))
  } finally {
    await view.unmount()
  }
})

test('a checkbox change in another window loads that list once here, reuses a fresh one and writes nothing back', async () => {
  const reads: string[] = []
  const host = mockHost({ requests: {
    ...listRequests,
    'prs.read': input => { reads.push(input.tab); return listRequests['prs.read'](input) }
  } })
  const view = await mount(sidebar, { host, locale: 'en' })
  const outside = async (value: boolean) => {
    await storage.set('prs.assignedOnly', value)
    await view.settled()
    assert.equal(view.valueOf(assigned), value)
  }
  try {
    await outside(false)
    assert.equal(view.find({ type: 'Skeleton' }), null)
    assert.ok(view.find(unrequested))
    await outside(true)
    assert.equal(view.find(unrequested), null)
    await outside(false)
    assert.ok(view.find(unrequested))
    assert.deepEqual(reads, ['review', 'needsReview'])
    // Only the three writes above: an answer to them would make two windows chase each other.
    assert.equal(host.callsOf('storage.set').length, 3)
  } finally {
    await view.unmount()
  }
})

/** Every state the box was drawn in, in order; undefined where only its space was kept. */
const boxes = (frames: string[]) => frames.map(frame => drawn(JSON.parse(frame), 'Checkbox', '')?.props.checked)

/** Storage whose saved checkbox answers only once released, with what was saved when it was asked. */
function slowChoice(saved: boolean) {
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  const reads: string[] = []
  const kept = { value: saved, unreadable: false }
  const host = mockHost({ requests: {
    ...listRequests,
    'prs.read': input => { reads.push(input.tab); return listRequests['prs.read'](input) }
  }, results: {
    'storage.get': async ({ key }: { key: string }) => {
      if (key !== 'prs.assignedOnly') return { value: null }
      const { value, unreadable } = kept
      if (unreadable) throw new Error('storage unavailable')
      await wait
      return { value }
    },
    'storage.set': ({ value }: { value: boolean }) => { kept.value = value; return { ok: true } }
  } })
  return { host, reads, kept, release }
}

test('a slow saved checkbox is never drawn or read in the other state, and a press made meanwhile wins', async () => {
  for (const saved of [false, true]) {
    for (const [copy, pressed] of [[null, false], [saved, false], [saved, true]] as const) {
      const { host, reads, kept, release } = slowChoice(saved)
      const { firstFrame, frames, mounting, change } = mountPending(host, { 'prs.lastAssigned': copy })
      try {
        assert.match(await firstFrame, /Reading pull requests/)
        assert.equal(boxes(frames)[0], copy ?? undefined)
        assert.equal(/"height":20\b/.test(frames[0]!), copy === null)
        if (pressed) change('Checkbox', !saved)
        release()
        const view = await mounting
        await view.settled()
        const shown = pressed ? !saved : saved
        assert.equal(view.valueOf(assigned), shown)
        assert.deepEqual(reads, [shown ? 'review' : 'needsReview'])
        if (!pressed) assert.ok(!boxes(frames).includes(!saved))
        assert.equal(kept.value, shown)
        assert.equal(view.persisted.plugin['prs.lastAssigned'], shown)
      } finally {
        release()
        await (await mounting).unmount()
      }
    }
  }
})

test('an unreadable saved checkbox ends checked and is not remembered', async () => {
  const reads: string[] = []
  const { firstFrame, frames, mounting } = mountPending(mockHost({ requests: {
    ...listRequests,
    'prs.read': input => { reads.push(input.tab); return listRequests['prs.read'](input) }
  }, results: { 'storage.get': () => { throw new Error('storage unavailable') } } }))
  const view = await mounting
  try {
    await firstFrame
    assert.equal(boxes(frames)[0], undefined)
    assert.equal(view.valueOf(assigned), true)
    assert.deepEqual(reads, ['review'])
    assert.equal(view.persisted.plugin['prs.lastAssigned'] ?? null, null)
  } finally {
    await view.unmount()
  }
})

test('a saved checkbox that does not answer in two seconds is drawn checked with its list, and its late answer does not undo a press', async () => {
  const { host, reads, kept, release } = slowChoice(true)
  const { firstFrame, frames, mounting } = mountPending(host)
  // The kit draws nothing more while an answer is pending, so ask the panel what it would draw now.
  const box = () => drawn(sidebar.default(), 'Checkbox', '')
  try {
    await firstFrame
    assert.equal(boxes(frames)[0], undefined)
    const deadline = performance.now() + 4000
    while (!(box() && reads.length) && performance.now() < deadline) {
      if (!box()) assert.deepEqual(reads, [])
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    assert.equal(box()?.props.checked, true)
    assert.deepEqual(reads, ['review'])
    kept.unreadable = true // A re-read after the press cannot repair a lost one.
    box()!.props.onChange(false)
    release()
    const view = await mounting
    await view.settled()
    assert.equal(view.valueOf(assigned), false)
    assert.deepEqual(reads, ['review', 'needsReview'])
    assert.equal(kept.value, false)
  } finally {
    release()
    await (await mounting).unmount()
  }
})

test('reopening the sidebar draws the last tab, search and checkbox at once', async () => {
  let kept: PrView | undefined
  let wait = Promise.resolve()
  const host = mockHost({ requests: {
    ...listRequests,
    'prs.cache': async ({ tab, view }) => {
      if (view) { kept = view; return {} }
      await wait
      return tab || !kept ? {} : { view: kept }
    }
  } })
  const before = await mount(sidebar, { host, locale: 'en' })
  await before.toggle(assigned)
  await before.type({ type: 'Input' }, 'billing')
  await before.select({ type: 'Tabs' }, 'all')
  await before.unmount()
  const copies = before.persisted.plugin
  assert.deepEqual(copies, { 'prs.lastAssigned': false, 'prs.lastView': { tab: 'all', search: 'billing' } })

  let release!: () => void
  wait = new Promise<void>(resolve => { release = resolve })
  const { firstFrame, frames, mounting } = mountPending(host, copies)
  try {
    await firstFrame
    release()
    const view = await mounting
    for (const frame of frames) {
      assert.equal(drawn(JSON.parse(frame), 'Tabs', '')!.props.value, 'all')
      assert.equal(drawn(JSON.parse(frame), 'Input', '')!.props.value, 'billing')
    }
    await view.select({ type: 'Tabs' }, 'review')
    assert.equal(view.valueOf(assigned), false)
  } finally {
    release()
    await (await mounting).unmount()
  }
})

test('a saved "off" with a saved "mine" tab reads only "mine", whichever answer is late', async () => {
  for (const slow of ['storage', 'worker'] as const) {
    let release!: () => void
    const wait = new Promise<void>(resolve => { release = resolve })
    const reads: string[] = []
    const { firstFrame, mounting } = mountPending(mockHost({ requests: {
      ...listRequests,
      'prs.cache': async ({ tab, view }) => {
        if (slow === 'worker') await wait
        return tab || view ? {} : { view: { tab: 'mine', search: '', offsets: {}, groups: {} } }
      },
      'prs.read': input => { reads.push(input.tab); return listRequests['prs.read'](input) }
    }, results: {
      'storage.get': async ({ key }: { key: string }) => {
        if (slow === 'storage') await wait
        return { value: key === 'prs.assignedOnly' ? false : null }
      }
    } }))
    try {
      await firstFrame
      release()
      const view = await mounting
      await view.settled()
      assert.equal(view.valueOf({ type: 'Tabs' }), 'mine')
      assert.deepEqual(reads, ['mine'])
      await view.select({ type: 'Tabs' }, 'review')
      assert.equal(view.valueOf(assigned), false)
      assert.deepEqual(reads, ['mine', 'needsReview'])
    } finally {
      release()
      await (await mounting).unmount()
    }
  }
})
