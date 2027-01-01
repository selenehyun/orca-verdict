import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mockHost, mount } from 'orca/testing'
import * as sidebar from '../../../../editor/sidebar-prs.tsx'
import { introPr, introSidebar } from '../../../../editor/sidebar-prs.check.ts'

const work = process.argv[2]
const { title, key, number } = introPr
let opened
const seed = introSidebar()
const host = mockHost({
  capabilities: ['workspace:read', 'storage:own', 'settings:own'],
  ...seed,
  requests: {
    ...seed.requests,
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
