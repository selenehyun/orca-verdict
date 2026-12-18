import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { callTool } from '../mcp/tools'
import { repliesDir, takeReplies } from './ask-reply'

test('review_reply routes each answer to its question id; taking one leaves the others', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-reply-'))
  try {
    const ctx = { cwd: home, now: () => '2026-12-18T10:00:00Z', env: { HOME: home } }
    await callTool('review_reply', { id: 'q-a', text: '**A**: `cart.ts:12`' }, ctx)
    await callTool('review_reply', { id: 'q-b', text: 'B' }, ctx)
    assert.deepEqual(await takeReplies(home, ['q-a', 'q-c']), { 'q-a': { text: '**A**: `cart.ts:12`', at: '2026-12-18T10:00:00Z' } })
    assert.deepEqual(await takeReplies(home, ['q-a']), {}, 'taken once')
    assert.deepEqual(Object.keys(await takeReplies(home, ['q-b', '../x'])), ['q-b'])
    assert.deepEqual(await readdir(repliesDir(home)), [])
    await assert.rejects(callTool('review_reply', { id: '../escape', text: 'x' }, ctx), /id/)
    await assert.rejects(callTool('review_reply', { id: 'q-d', text: '' }, ctx), /text/)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
