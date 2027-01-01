import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mockHost, mount } from 'orca/testing'
import * as sidebar from '../../../../editor/sidebar-prs.tsx'
import { filtersOn } from '../../../../editor/sidebar-prs.check.ts'
import { searchOf } from '../../../../src/pr-filters.ts'
import { sortedListKey } from '../../../../src/pr-sort.ts'

const work = process.argv[2], title = 'Free shipping for VIP orders'
const key = 'acme/shop', number = 128
const rows = [
  { title, number, author: 'maya', review: 'required', checks: 'passed' },
  { title: 'Keep the cart after sign-in', number: 127, author: 'leo', checks: 'passed' },
  { title: 'Send a receipt after checkout', number: 124, author: 'jo', checks: 'running' }
]
let opened
const host = mockHost({
  capabilities: ['workspace:read', 'storage:own', 'settings:own'],
  storage: { 'prs.filters': filtersOn('requested', 'wip') },
  requests: {
    'prs.cache': {},
    'prs.order': { focused: key, recent: [] },
    'prs.current': null,
    'prs.account': { ok: true, value: 'you' },
    'prs.read': ({ filters, sort = 'updated-desc' }) => ({ ok: true, value: {
      account: 'you', current: null, list: { [sortedListKey(searchOf(filters), sort)]: {
        at: Date.now(), projects: [{ key, name: 'shop', count: rows.length, next: null, error: null, rows }], warning: null
      } }
    } }),
    'prs.counts': { ok: true, value: [3, 0, 3, 3] },
    'prs.open': (input) => { opened = input; return { ok: true, value: key + '#' + number } }
  }
})
const view = await mount(sidebar, { host, theme: 'dark', locale: 'en' })
try {
  await view.settled()
  const tree = view.tree()
  await view.press({ type: 'ListItem', text: new RegExp(title) })
  assert.equal(opened.key, key)
  assert.equal(opened.number, number)
  const active = view.tree()
  assert.notDeepEqual(tree, active)
  assert.deepEqual(view.errors, [])
  writeFileSync(join(work, 'sidebar.json'), JSON.stringify({ tree, active, title, row: key + '#' + number }))
} finally { await view.unmount() }
