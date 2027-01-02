import { mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { callTool } from '../mcp/tools'
import * as main from './worker'
import { ownDir, recordSession, rememberOwn, repliesDir, sessionHasReply, sessionsDir, sweep, takeReplies, tracesDir, writeAtomic, writeOver } from './ask-reply'

test('review_reply routes each answer to its question id; taking one leaves the others', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-reply-'))
  const real = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  process.env.HOME = process.env.USERPROFILE = home // review_reply writes under homedir(), which reads these
  try {
    const ctx = { cwd: home }
    await callTool('review_reply', { id: 'q-a', text: '**A**: `cart.ts:12`' }, ctx)
    await callTool('review_reply', { id: 'q-b', text: 'B' }, ctx)
    const taken = await takeReplies(home, ['q-a', 'q-c'])
    assert.deepEqual(Object.keys(taken), ['q-a'])
    assert.equal(taken['q-a'].text, '**A**: `cart.ts:12`')
    assert.match(taken['q-a'].at, /^\d{4}-\d\d-\d\dT/)
    assert.deepEqual(Object.keys(await takeReplies(home, ['q-a'])), ['q-a'], 'kept for the sweep: the frame may not have received it')
    assert.deepEqual(Object.keys(await takeReplies(home, ['q-b', '../x'])), ['q-b'])
    await assert.rejects(callTool('review_reply', { id: '../escape', text: 'x' }, ctx), /id/)
    await assert.rejects(callTool('review_reply', { id: 'q-d', text: '' }, ctx), /text/)
  } finally {
    for (const [k, v] of Object.entries(real)) v === undefined ? delete process.env[k] : (process.env[k] = v)
    await rm(home, { recursive: true, force: true })
  }
})

test('an inline answer can carry a proposal but no authorization', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-proposal-'))
  const previous = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  process.env.HOME = process.env.USERPROFILE = home
  const worker = await mountWorker(main, { host: mockHost({}) })
  try {
    const proposal = { changes: ['Regenerate the lockfile'], commit: true, push: true }
    await callTool('review_reply', { id: 'q-change', text: 'I can update the lockfile.', proposal: { ...proposal, approved: true }, token: 'q-change' }, { cwd: home })
    const response = await worker.request('ask.replies', { ids: ['q-change'] })
    assert.ok('replies' in response)
    assert.deepEqual(response.replies['q-change'].proposal, proposal)
    assert.equal('token' in response.replies['q-change'], false)
    await assert.rejects(worker.request('gh.changeApply', { token: 'q-change', choice: { id: 'codex' }, context: '' }), /ask.changeAgain/)
    await assert.rejects(callTool('review_reply', { id: 'q-invalid', text: 'Invalid', proposal: { ...proposal, commit: false } }, { cwd: home }), /push requires commit/)
    // What the reviewer cannot see on the card never reaches the working agent.
    for (const hidden of ['\u202e', '\u200b', '\u{e0041}', '\u2028', '\u3164', '\ufe0f'])
      await assert.rejects(callTool('review_reply', { id: 'q-hidden', text: 'Hidden', proposal: { ...proposal, changes: [`Tidy${hidden}up`] } }, { cwd: home }), /invisible characters/)
  } finally {
    await worker.deactivate()
    for (const [key, value] of Object.entries(previous)) value === undefined ? delete process.env[key] : (process.env[key] = value)
    await rm(home, { recursive: true, force: true })
  }
})

test('an answer can suggest a GitHub reply; one that is not plain short text never reaches the reply box', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-suggest-'))
  const previous = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  process.env.HOME = process.env.USERPROFILE = home
  const worker = await mountWorker(main, { host: mockHost({}) })
  try {
    const send = (id: string, githubReply: unknown) => callTool('review_reply', { id, text: 'Yes.', githubReply }, { cwd: home })
    const read = async (id: string) => {
      const got = await worker.request('ask.replies', { ids: [id] })
      assert.ok('replies' in got)
      return got.replies[id]
    }
    await send('q-reply', ' Right, \u2764\ufe0f \u{1f468}\u200d\u{1f4bb}\r\n\r\nI will clamp `total` at 0. ')
    assert.equal((await read('q-reply'))!.githubReply, 'Right, \u2764\ufe0f \u{1f468}\u200d\u{1f4bb}\n\nI will clamp `total` at 0.')
    // A family, two flags, a skin tone, a heart and a heart on fire.
    const emoji = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467} \u{1f1f0}\u{1f1f7} \u{1f3f3}\ufe0f\u200d\u{1f308} \u{1f44d}\u{1f3fd} \u2764\ufe0f \u2764\ufe0f\u200d\u{1f525}'
    await send('q-emoji', emoji)
    assert.equal((await read('q-emoji'))!.githubReply, emoji)
    // GitHub Markdown and tags alike come through as written: nothing is rewritten, the box shows it as text.
    await send('q-markdown', 'Two things:\n\n- **Round** it\n- Keep <b>`VIP`</b>\n\n```suggestion\n  if (vip) return Math.round(total * 0.8)\n```')
    assert.equal((await read('q-markdown'))!.githubReply, 'Two things:\n\n- **Round** it\n- Keep <b>`VIP`</b>\n\n```suggestion\n  if (vip) return Math.round(total * 0.8)\n```')
    await send('q-none', '')
    assert.equal('githubReply' in (await read('q-none'))!, false)
    await send('q-null', null) // some clients send null for an argument left out
    assert.equal('githubReply' in (await read('q-null'))!, false)
    for (const bad of [['x'], 'x'.repeat(1001), 'a\u0007b', 'a\u202eb', 'a\u200bb', 'a\u{e0041}b', 'a\u200eb', 'a\u00adb', 'a\u3164b', 'a\u{e0100}b', 'Done' + '\u200d'.repeat(900), 'Done' + '\ufe0f\u200d\u200c'.repeat(300)])
      await assert.rejects(send('q-bad', bad), /githubReply/)
    // Written by something else than the tool: the answer still comes, without the reply.
    await writeFile(join(repliesDir(home), 'q-file.json'), JSON.stringify({ text: 'Yes.', at: '', githubReply: 'a\u202eb' }))
    assert.deepEqual(await read('q-file'), { text: 'Yes.', at: '' })
  } finally {
    await worker.deactivate()
    for (const [key, value] of Object.entries(previous)) value === undefined ? delete process.env[key] : (process.env[key] = value)
    await rm(home, { recursive: true, force: true })
  }
})

test('an answer without the githubReply field can end with the reply in a block; anything else stays in the answer', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-reply-block-'))
  const previous = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  process.env.HOME = process.env.USERPROFILE = home
  const worker = await mountWorker(main, { host: mockHost({}) })
  try {
    await mkdir(repliesDir(home), { recursive: true })
    const read = async (text: string, more = {}, suggest = ['q-old']) => {
      await writeFile(join(repliesDir(home), 'q-old.json'), JSON.stringify({ text, at: '', ...more }))
      const got = await worker.request('ask.replies', { ids: ['q-old'], suggest })
      assert.ok('replies' in got)
      return got.replies['q-old']
    }
    const good = 'It is used.\n\n````github-reply\nYes, it is.\n````\n'
    assert.deepEqual(await read(good), { at: '', text: 'It is used.', githubReply: 'Yes, it is.' })
    assert.deepEqual(await read('Code:\n```ts\na()\n```\r\n```github-reply\r\nYes.\r\n```\r\n'), { at: '', text: 'Code:\n```ts\na()\n```', githubReply: 'Yes.' })
    assert.deepEqual(await read('Round it.\n````github-reply\nPlease round:\n```suggestion\n  return 1\n```\n````'), { at: '', text: 'Round it.', githubReply: 'Please round:\n```suggestion\n  return 1\n```' })
    // The field wins, and a question that asked for no reply gets none.
    assert.deepEqual(await read(good, { githubReply: 'From the field.' }), { at: '', text: good, githubReply: 'From the field.' })
    assert.deepEqual(await read(good, {}, []), { at: '', text: good })
    for (const plain of [
      'A.\n````github-reply\nnever closed',
      'A.\n````github-reply\nclosed by too few\n```',
      'A.\n```github-reply\nTwo:\n```suggestion\nx\n```\n```',
      'A.\n````github-reply\nin the middle\n````\nMore.',
      'A.\n````md\n```github-reply\nan example\n```\n````',
      'A.\n````github-reply\n' + 'x'.repeat(1001) + '\n````',
      'A.\n````github-reply\nhid\u202eden\n````',
      'A.\n````github-reply\n````',
      '````github-reply\nnothing else\n````'
    ]) assert.deepEqual(await read(plain), { at: '', text: plain })
  } finally {
    await worker.deactivate()
    for (const [key, value] of Object.entries(previous)) value === undefined ? delete process.env[key] : (process.env[key] = value)
    await rm(home, { recursive: true, force: true })
  }
})

test('review_reply carries ordered trace hops to the line question', async () => {
  const homedir = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const previous = process.env[homedir]
  const home = await mkdtemp(join(tmpdir(), 'verdict-trace-reply-'))
  process.env[homedir] = home
  try {
    await callTool('review_reply', { id: 'q-trace', text: 'Call path', steps: [{ kind: 'trace', hops: [
      { path: 'src/checkout.ts', ref: 'head', line: 3, note: 'Calls discount' },
      { path: 'src/cart.ts', ref: 'head', line: 10, note: 'Applies discount' }
    ] }] }, { cwd: home })
    assert.deepEqual((await takeReplies(home, ['q-trace']))['q-trace'].steps, [{
      id: 'step-1', kind: 'trace', hops: [
        { path: 'src/checkout.ts', ref: 'head', line: 3, note: 'Calls discount' },
        { path: 'src/cart.ts', ref: 'head', line: 10, note: 'Applies discount' }
      ]
    }])
  } finally {
    if (previous === undefined) delete process.env[homedir]
    else process.env[homedir] = previous
    await rm(home, { recursive: true, force: true })
  }
})

test('a large trace reply crosses the worker bridge in JSON parts', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-large-reply-'))
  const original = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  process.env.HOME = process.env.USERPROFILE = home
  const worker = await mountWorker(main, { host: mockHost({}) })
  try {
    const hops = Array.from({ length: 2100 }, (_, i) => ({ path: 'src/cart.ts', ref: 'head', line: i + 1, note: 'Read' }))
    await callTool('review_reply', { id: 'q-large', text: 'Call path', steps: [{ kind: 'trace', hops }] }, { cwd: home })
    const response = await worker.request('ask.replies', { ids: ['q-large'] })
    assert.ok('parts' in response)
    const chunk = await worker.request('answer.part', { token: response.parts, offset: 0 })
    const { replies } = JSON.parse(chunk.text)
    assert.equal(replies['q-large'].steps[0].hops.length, 2100)
    assert.deepEqual(replies['q-large'].steps[0].hops.at(-1), { path: 'src/cart.ts', ref: 'head', line: 2100, note: 'Read' })
  } finally {
    await worker.deactivate()
    for (const [k, v] of Object.entries(original)) v === undefined ? delete process.env[k] : (process.env[k] = v)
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
    const ago = (days: number) => new Date(Date.now() - days * 24 * 3600_000)
    await utimes(join(repliesDir(home), 'old.json'), ago(31), ago(31))
    await utimes(join(repliesDir(home), 'fresh.json'), ago(29), ago(29))
    await utimes(join(sessionsDir(home), 'older.json'), ago(29), ago(29))
    assert.equal(await sweep(home), 1)
    assert.deepEqual(await readdir(repliesDir(home)), ['fresh.json'])
    assert.deepEqual((await readdir(sessionsDir(home))).sort(), ['new.json', 'older.json'], 'session records last 30 days')
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('old traces are swept by their own name only, and not through a link', async () => {
  const home = await mkdtemp(join(tmpdir(), 'verdict-reply-'))
  try {
    const dir = tracesDir(home)
    await mkdir(dir, { recursive: true })
    const trace = 'director-my.repo-0a1b2c3d-2026-01-02T03-04-05-678Z.json'
    const month = new Date(Date.now() - 31 * 24 * 3600_000)
    for (const n of [trace, 'notes.md', 'director-plan.json']) await writeFile(join(dir, n), '{}'), await utimes(join(dir, n), month, month)
    // The folder is a link: what it points at is not Verdict's.
    await rename(dir, join(home, 'repo'))
    await symlink(join(home, 'repo'), dir)
    assert.equal(await sweep(home), 0)
    await rm(dir)
    await rename(join(home, 'repo'), dir)
    assert.equal(await sweep(home), 1)
    assert.deepEqual((await readdir(dir)).sort(), ['director-plan.json', 'notes.md'])
    // What was decided here is kept for a year.
    await rememberOwn(home, ['old', 'newer'])
    const [old, newer] = await readdir(ownDir(home))
    for (const [n, days] of [[old, 366], [newer, 300]] as const) await utimes(join(ownDir(home), n!), new Date(Date.now() - days * 24 * 3600_000), new Date(Date.now() - days * 24 * 3600_000))
    assert.equal(await sweep(home), 1)
    assert.deepEqual(await readdir(ownDir(home)), [newer])
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('two that wait for a crashed holder at once: one saves, the other is told the file moved on', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-lock-'))
  try {
    const file = join(dir, 'a.json')
    await writeFile(file, 'old')
    await mkdir(join(dir, '.a.json.lock'))
    await writeFile(join(dir, '.a.json.lock', 'crashed'), 'half')
    const ends = await Promise.all(['one', 'two'].map(async (text) => ({ text, end: await writeOver(file, 'old', text) })))
    assert.deepEqual(ends.map((x) => x.end).sort(), ['moved', 'saved'])
    assert.equal(await readFile(file, 'utf8'), ends.find((x) => x.end === 'saved')!.text)
    assert.deepEqual(await readdir(dir), ['a.json'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a save waits while another program has the file open, as Windows can refuse the rename and the next read; it never goes over what came meanwhile', async () => {
  const builtin = (process as unknown as { getBuiltinModule(name: string): Record<string, (...a: any[]) => any> }).getBuiltinModule
  const [fs, sync] = [builtin('fs/promises'), () => builtin('module').syncBuiltinESMExports()]
  const real = fs.rename!
  const realRead = fs.readFile!
  const dir = await mkdtemp(join(tmpdir(), 'verdict-open-'))
  const file = join(dir, 'a.json')
  /** The next renames over the file fail with these, each after `meanwhile`. */
  let codes: string[] = []
  let meanwhile = async () => {}
  let readBlocked = false
  try {
    fs.rename = async (from: string, to: string) => {
      const code = to === file && codes.shift()
      if (!code) return real(from, to)
      await meanwhile()
      throw Object.assign(new Error(`${code}: operation not permitted, rename`), { code })
    }
    fs.readFile = async (path: string, ...args: unknown[]) => {
      if (path === file && readBlocked) {
        readBlocked = false
        throw Object.assign(new Error('EBUSY: file in use, read'), { code: 'EBUSY' })
      }
      return realRead(path, ...args)
    }
    sync()
    await writeFile(file, 'old')
    codes = ['EPERM', 'EACCES', 'EBUSY']
    await writeAtomic(file, 'one')
    assert.equal(await readFile(file, 'utf8'), 'one')
    codes = ['EPERM', 'EACCES', 'EBUSY']
    meanwhile = async () => { readBlocked = true }
    assert.equal(await writeOver(file, 'one', 'two'), 'saved')
    assert.equal(await readFile(file, 'utf8'), 'two')

    codes = ['EPERM']
    meanwhile = () => writeFile(file, 'theirs')
    assert.equal(await writeOver(file, 'two', 'three'), 'moved')
    meanwhile = async () => {}

    codes = Array(1000).fill('EACCES')
    await assert.rejects(writeOver(file, 'theirs', 'four'), /EACCES/)
    codes = ['ENOSPC']
    await assert.rejects(writeAtomic(file, 'five'), /ENOSPC/)
    assert.equal(await readFile(file, 'utf8'), 'theirs')
    assert.deepEqual(await readdir(dir), ['a.json'])
  } finally {
    fs.rename = real
    fs.readFile = realRead
    sync()
    await rm(dir, { recursive: true, force: true })
  }
})
