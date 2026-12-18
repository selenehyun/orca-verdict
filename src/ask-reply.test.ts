import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { callTool } from '../mcp/tools'
import { recordSession, repliesDir, sessionHasReply, sessionsDir, sweep, takeReplies } from './ask-reply'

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

test('a session knows review_reply only if its server listed it; old replies are swept', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-reply-'))
  try {
    await recordSession(home, 'new', ['review_answer', 'review_reply'])
    await recordSession(home, 'older', ['review_answer'])
    assert.equal(await sessionHasReply(home, 'new'), true)
    assert.equal(await sessionHasReply(home, 'older'), false)
    assert.equal(await sessionHasReply(home, 'never-recorded'), undefined, 'unknown: an older server, or a session id that changed')
    await mkdir(repliesDir(home), { recursive: true })
    for (const n of ['old.json', 'fresh.json']) await writeFile(join(repliesDir(home), n), '{}')
    const day = new Date(Date.now() - 25 * 3600_000)
    await utimes(join(repliesDir(home), 'old.json'), day, day)
    await utimes(join(sessionsDir(home), 'older.json'), day, day)
    assert.equal(await sweep(home), 1)
    assert.deepEqual(await readdir(repliesDir(home)), ['fresh.json'])
    assert.deepEqual((await readdir(sessionsDir(home))).sort(), ['new.json', 'older.json'], 'session records last 30 days')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
