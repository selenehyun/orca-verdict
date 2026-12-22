import { assert, mockHost, mount, test } from 'orca/testing'
import * as sidebar from './sidebar-prs'
import scenarios, { listRequests, seeded } from './sidebar-prs.check.ts'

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
    assert.equal(view.find({ type: 'Text', text: 'Checks failed' })?.props.tone, 'danger')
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
      attention: ['failed', 'changes', 'commits', 'draft'] as import('orca').PrAttention[]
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
