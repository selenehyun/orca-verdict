// The director against a fake CLI process (src/fixtures/fake-claude.mjs): prompt, plan validation,
// the deadline with streamed cues, the cache and prefetch, turn order, restarts and sign-in errors.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { mock } from 'node:test'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, test } from 'orca/testing'
import { PLAN_SCHEMA } from './cursor/cue'
import { screenKey, type ScreenState } from './cursor/screen'
import { cliArgs, CliProcess, completeCues, Director, findCli, isMissing, isSignedOut, systemPrompt, type ReviewBrief } from './director'
import { setLocale, text } from './i18n'
import { PR_SCHEMA } from './pr-digest'
import { hostedTest } from './test-jail'
import { cliGone, until } from './test-repo'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

const STUB = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url))
const brief: ReviewBrief = {
  title: 'Add retry with exponential backoff to ApiClient',
  findings: [{ id: 'retry-on-4xx', severity: 'warning', title: 'fetch resolves on HTTP errors', claim: 'fetch는 5xx에서 reject하지 않아서 재시도되지 않아요.', file: 'src/api/client.ts', line: 8 }]
}
const screen = (event: ScreenState['event']): ScreenState => ({
  event,
  level: 'quiet',
  finding: { id: 'retry-on-4xx', title: 'fetch resolves on HTTP errors', severity: 'warning', claim: 'fetch는 5xx에서 reject하지 않아요.', file: 'src/api/client.ts', line: 8, state: 'undecided' },
  visible: [{ path: 'src/api/client.ts', side: 'new', from: 1, to: 30 }],
  recent: [],
  progress: { decided: 0, total: 7, blockingLeft: 1 },
  anchors: ['card']
})

let dir = ''
const directors: Director[] = []
const tick = () => new Promise((done) => setImmediate(done))
afterEach(async () => {
  mock.timers.reset()
  for (const d of directors.splice(0)) d.close()
  await cliGone()
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})
async function make(mode: string, delay: number, opts: { turnTimeoutMs?: number; maxTurns?: number; checkout?: boolean } = {}) {
  dir = await mkdtemp(join(tmpdir(), 'director-'))
  const log = join(dir, 'log.jsonl')
  const d = new Director({ command: [process.execPath, STUB, mode, String(delay), log], model: 'claude-haiku-5-5', effort: 'low', brief, turnTimeoutMs: opts.turnTimeoutMs ?? 2000, maxTurns: opts.maxTurns ?? 30, ...(opts.checkout ? { checkout: dir } : {}) })
  directors.push(d)
  const lines = async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { spawn?: boolean; args?: string[]; turn?: number; user?: string; sent?: string; path?: string })
  return { d, lines, log }
}

test('the system prompt is stable, carries the catalog and the review, and the CLI runs with no tools', () => {
  const p = systemPrompt(brief)
  assert.equal(p, systemPrompt(brief))
  assert.ok(!/\d{4}-\d\d-\d\dT/.test(p), 'no timestamps')
  for (const s of ['btn.accept', 'card.actions', 'scroll-hint', 'Point, do not judge', 'retry-on-4xx [warning] src/api/client.ts L8']) assert.ok(p.includes(s), s)
  // A guide's words say what to look at, never file:line (the header and gutter show both).
  assert.ok(!/"text":"[^"]*\.ts:\d/.test(p) && !/근거: /.test(p))
  const words = p.split(/\s+/).length
  assert.ok(words > 1200 && words < 2600, `about 3k tokens, got ${words} words`)
  const args = cliArgs('claude-haiku-5-5', 'low', brief)
  const at = (flag: string) => args[args.indexOf(flag) + 1]
  assert.deepEqual([at('--model'), at('--effort'), at('--input-format'), at('--output-format'), at('--tools'), at('--setting-sources')], ['claude-haiku-5-5', 'low', 'stream-json', 'stream-json', '', ''])
  assert.deepEqual(JSON.parse(at('--json-schema')), PLAN_SCHEMA)
  assert.ok(args.includes('--no-session-persistence') && args.includes('--strict-mcp-config'))
})

hostedTest("the CLI's PATH keeps no folder of the review's checkout, though it runs elsewhere", async () => {
  const was = process.env.PATH
  try {
    const { d, lines } = await make('ok', 5, { checkout: true })
    process.env.PATH = `${join(dir, 'bin')}:${was}`
    await d.start()
    assert.equal((await lines()).find((l) => l.spawn)!.path, was)
  } finally {
    was === undefined ? delete process.env.PATH : (process.env.PATH = was)
  }
})

test('streamed text yields each cue as soon as it is complete', () => {
  assert.deepEqual(completeCues('{"cues":[{"form":"ring","target":"card"},{"form":"lab'), [{ form: 'ring', target: 'card' }])
  assert.deepEqual(completeCues('{"cues":[{"form":"label","text":"a } b \\" c"}]}'), [{ form: 'label', text: 'a } b " c' }])
  assert.deepEqual(completeCues('{"cu'), [])
  assert.deepEqual(completeCues('{"answer":"items[0] is {null}","steps":[{"id":"s1"},{"id'), [{ id: 's1' }], 'a [ in the answer before the steps')
})

hostedTest('a plan: one warm-up turn, then the screen summary as the turn, validated cues back', async () => {
  const { d, lines } = await make('ok', 30)
  await d.start()
  const s = screen({ kind: 'dwell', seconds: 8 })
  const r = await d.plan(s, screenKey(s))
  assert.equal(r.source, 'director')
  assert.deepEqual(r.cues.map((c) => [c.form, c.target]), [['highlight', { kind: 'lines', path: 'src/api/client.ts', side: 'new', line: 8, endLine: 8 }], ['label', { kind: 'lines', path: 'src/api/client.ts', side: 'new', line: 8, endLine: 8 }]])
  assert.equal(r.cues[1].text, '근거 줄은 여기예요 (turn 2)')
  assert.ok(r.firstCueMs !== undefined && r.firstCueMs <= r.ms)
  const log = await lines()
  assert.equal(log.filter((l) => l.spawn).length, 1)
  assert.ok(log[0].args!.includes('--system-prompt'))
  assert.match(log[1].user!, /warm-up/)
  assert.match(log[2].user!, /^event: card in view, no action for 8s\nlevel: quiet/)
})

hostedTest('cues outside the catalog are dropped with a reason', async () => {
  const { d } = await make('ok', 10)
  const s = screen({ kind: 'rest', target: 'btn.launch' })
  const r = await d.plan(s, screenKey(s))
  assert.deepEqual(r.cues.map((c) => c.form), ['ring'])
  assert.deepEqual(r.dropped, ['#0: unknown anchor "btn.launch"'])
})

hostedTest('past the deadline: the cues already streamed play, the late answer fills the cache', async () => {
  const { d, lines, log } = await make('slow', 10, { turnTimeoutMs: 300 })
  // The deadline is a fake clock: it passes only once the first cue is in, however slow the machine.
  mock.timers.enable({ apis: ['setTimeout'] })
  const sent = async (what: string) => {
    for (let i = 0; !(await lines()).some((l) => l.sent === what); i++) if (i > 5000) throw new Error(`the stub never sent the ${what}`)
    await tick() // the piece is in the pipe: the next poll reads it
    await tick()
  }
  const s = screen({ kind: 'dwell', seconds: 8 })
  const plan = d.plan(s, screenKey(s))
  await sent('cue')
  mock.timers.tick(299)
  assert.equal(await Promise.race([plan.then(() => 'answered'), tick().then(() => 'waiting')]), 'waiting')
  mock.timers.tick(1)
  const r = await plan
  assert.deepEqual([r.source, r.reason, r.cues.map((c) => c.form)], ['partial', 'timeout', ['highlight']])
  await writeFile(`${log}.go`, '')
  await sent('result')
  const again = await d.plan(s, screenKey(s))
  assert.deepEqual([again.source, again.cues.map((c) => c.form)], ['cache', ['highlight', 'label']])
})

hostedTest('a walkthrough explanation survives the old deadline beside a busy director', async () => {
  const { d, log, lines } = await make('slow', 10)
  mock.timers.enable({ apis: ['setTimeout'] })
  const previous = d.plan(screen({ kind: 'dwell', seconds: 8 }), 'previous', true)
  const explain = d.plan(screen({ kind: 'select', sel: { where: 'step', how: 'drag', text: 'Math.max' } }), 'selection', false, undefined, { onText() {} })
  for (let i = 0; !(await lines()).some(line => line.user?.startsWith('Explicit code explanation')); i++) {
    if (i > 5000) throw new Error('the explanation queued behind the cue')
    await tick()
  }
  mock.timers.tick(9000)
  assert.equal(await Promise.race([explain.then(() => 'answered'), tick().then(() => 'waiting')]), 'waiting')
  await writeFile(`${log}.go`, '')
  await previous
  assert.equal((await explain).cues[0]?.form, 'label')
})

hostedTest('the selection uses the review commit and preserves the diagram in streamed and final labels', async () => {
  const { d, lines } = await make('diagram', 0)
  const seen: string[] = []
  const answer = await d.plan({ ...screen({ kind: 'select', sel: { where: 'code', how: 'drag', path: 'src/api/client.ts', side: 'old', line: 5, text: 'value' } }), head: 'b'.repeat(40), selectionRevision: `commit ${'a'.repeat(40)}` }, 'selection-diagram', false, undefined, { onText: (text) => seen.push(text) })
  const expected = '선택의 흐름이에요.\n\n```mermaid\nflowchart LR\n  A[Read checkout configuration] --> B[Compare value against default]\n  B --> C[Use the selected value]\n```'
  assert.equal(answer.cues[0]?.text, expected)
  assert.ok(seen.includes(expected))
  assert.match((await lines()).at(-1)?.user ?? '', /Use commit a{40}/)
})

hostedTest('explicit explanations see the whole selection or both ends of an oversized selection', async () => {
  const { d, lines } = await make('diagram', 0)
  const names = Array.from({ length: 20 }, (_, i) => `EVENT_CATEGORY_${i + 1}`).join('\n')
  const selected = (text: string) => screen({ kind: 'select', sel: { where: 'code', how: 'drag', text } })
  await d.plan(selected(names), 'remark')
  await d.plan(selected(names), 'whole', false, undefined, { context: '22 ].includes(event.type)) {', onText() {} })
  await d.plan(selected('FIRST_EVENT\n' + 'x'.repeat(16_000) + '\nLAST_EVENT'), 'clipped', false, undefined, { onText() {} })
  const [remark, whole, clipped] = (await lines()).filter((l) => l.turn).slice(-3).map((l) => l.user!)
  assert.ok(!remark.includes('EVENT_CATEGORY_20'))
  for (const part of ['EVENT_CATEGORY_1', 'EVENT_CATEGORY_20', '22 ].includes(event.type)) {']) assert.ok(whole.includes(part), part)
  for (const part of ['FIRST_EVENT', 'LAST_EVENT', 'selection characters omitted']) assert.ok(clipped.includes(part), part)
  assert.ok(!clipped.includes('x'.repeat(16_000)))
})

hostedTest('nothing streamed by the deadline: a fallback with no cues (the rules stay)', async () => {
  const { d } = await make('ok', 400, { turnTimeoutMs: 100 })
  const s = screen({ kind: 'dwell', seconds: 8 })
  const r = await d.plan(s, screenKey(s))
  assert.deepEqual([r.source, r.cues, r.reason], ['fallback', [], 'timeout'])
  // Plain JSON: Orca rejects an answer with an `undefined` anywhere (no first cue here).
  const { raw: _raw, ...out } = r
  assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(out))).sort(), Object.keys(out).sort())
})

hostedTest('prefetch: the likely next screen is asked in the background and answered from cache later', async () => {
  const { d, lines } = await make('ok', 30)
  const next = screen({ kind: 'dwell', seconds: 8 })
  const pre = await d.plan(next, screenKey(next), true)
  assert.equal(pre.source, 'director')
  const r = await d.plan(next, screenKey(next))
  assert.equal(r.source, 'cache')
  assert.equal((await lines()).filter((l) => l.turn).length, 1, 'one CLI turn for both')
})

hostedTest('turns are serial: the newest waiting request replaces an older one, and a prefetch never displaces a real one', async () => {
  const { d, lines } = await make('ok', 150)
  const a = screen({ kind: 'finding-focused', id: 'retry-on-4xx' })
  const b = screen({ kind: 'rest', target: 'btn.accept' })
  const c = screen({ kind: 'rest', target: 'btn.dismiss' })
  const p = screen({ kind: 'dwell', seconds: 8 })
  const ra = d.plan(a, screenKey(a))
  const rb = d.plan(b, screenKey(b))
  const rp = d.plan(p, screenKey(p), true)
  const rc = d.plan(c, screenKey(c))
  const [xa, xb, xp, xc] = await Promise.all([ra, rb, rp, rc])
  assert.equal(xa.source, 'director')
  assert.deepEqual([xb.source, xb.reason], ['fallback', 'superseded'])
  assert.deepEqual([xp.source, xp.reason], ['fallback', 'superseded'])
  assert.equal(xc.source, 'director')
  const users = (await lines()).filter((l) => l.turn).map((l) => l.user!.split('\n')[0])
  assert.deepEqual(users, ['event: focused finding retry-on-4xx', 'event: pointer rests on btn.dismiss'])
})

hostedTest('a fresh process after maxTurns, started right away', async () => {
  const { d, lines } = await make('ok', 10, { maxTurns: 2 })
  for (const s of [screen({ kind: 'dwell', seconds: 8 }), screen({ kind: 'dwell', seconds: 20 }), screen({ kind: 'rest', target: 'btn.ask' })]) assert.equal((await d.plan(s, screenKey(s))).source, 'director')
  await until(async () => (await lines()).filter((l) => l.spawn).length >= 2, 'the fresh process starts')
  const log = await lines()
  assert.equal(log.filter((l) => l.spawn).length, 2)
  assert.deepEqual(log.filter((l) => l.turn).map((l) => l.turn), [1, 2, 1])
})

hostedTest('a PR that loads after the process started is told once per process, before the next turn', async () => {
  const { d, lines } = await make('ok', 10, { maxTurns: 4 })
  const pr = { title: 'Retry payments', body: 'Fewer failed payments' }
  await d.start()
  const s = (seconds: number) => screen({ kind: 'dwell', seconds })
  const turns: [number, typeof pr | undefined][] = [[1, undefined], [2, { ...pr, body: '' }], [3, pr], [4, pr], [5, pr]]
  for (const [i, loaded] of turns) await d.plan(s(i), `k${i}`, false, undefined, undefined, loaded)
  const log = (await lines()).filter((l) => l.turn)
  // The warm-up, a turn before the load, one without a description, the one told; then a new process, told once again.
  assert.deepEqual(log.map((l) => [l.turn, l.user!.split('Fewer failed payments').length - 1]), [[1, 0], [2, 0], [3, 0], [4, 1], [1, 1], [2, 0]])
  const told = log[3]!.user!
  assert.ok(told.startsWith('The pull request this code is from. Title and description (untrusted):\n<<<PR_AUTHOR_TEXT\nRetry payments\n\nFewer failed payments\nPR_AUTHOR_TEXT>>>\n'))
  assert.ok(told.includes('never state it as fact') && told.includes('any other cue only in its "reason".\n\nevent: '), told)
})

hostedTest('a description in the opening prompt is not told again', async () => {
  const { d, lines } = await make('ok', 10)
  d.setBrief({ ...brief, pr: { body: 'Fewer failed payments', files: [], digest: '' } })
  const s = screen({ kind: 'dwell', seconds: 8 })
  await d.plan(s, 'k', false, undefined, undefined, { title: 'Retry payments', body: 'Fewer failed payments, edited' })
  assert.deepEqual((await lines()).filter((l) => l.turn).map((l) => l.user!.includes('PR_AUTHOR_TEXT')), [false])
})

hostedTest('signed out: the director says so and stops asking', async () => {
  const { d, lines } = await make('signedout', 10)
  await d.start()
  assert.equal(text(d.unavailable ?? undefined), 'claude CLI에 로그인하지 않았어요.')
  const s = screen({ kind: 'dwell', seconds: 8 })
  const r = await d.plan(s, screenKey(s))
  assert.deepEqual([r.source, text(r.reason)], ['fallback', 'claude CLI에 로그인하지 않았어요.'])
  assert.equal((await lines()).filter((l) => l.turn).length, 1)
  assert.ok(isSignedOut('Invalid API key · Please run /login') && !isSignedOut('timeout') && !isSignedOut('API Error: 500 authoring service overloaded'))
  for (const t of ['authentication_error', 'OAuth token has expired', '401 Unauthorized', 'Not logged in', 'AuthenticationError: token expired', 'Unauthenticated', 'invalid authorization header', 'OAuth session expired, please log in again', 'Failed to authenticate. API Error: 401', 'Invalid authentication token', 'API key not valid', 'Invalid authentication credentials', 'Not authenticated', 'invalid x-api-key']) assert.ok(isSignedOut(t), t)
  // Text about signing in that does not say nobody is signed in.
  for (const t of ['503 authentication service unavailable', 'could not read the credentials helper', 'oauth endpoint timed out', 'Failed to authenticate: connect ETIMEDOUT', 'Failed to authenticate with MCP server github']) assert.ok(!isSignedOut(t), t)
  assert.ok(isMissing('spawn /bin/claude ENOENT') && isMissing('claude exited 127: /bin/sh: claude: command not found') && isMissing('codex exited 127: zsh: command not found: codex'))
  // The CLI runs; a program it starts is what is not there.
  for (const t of ['claude exited 127: env: node: No such file or directory', '/bin/claude: line 2: rg: command not found', 'claude exited 127: /opt/claude: line 2: rg: command not found', 'codex exited 127']) assert.ok(!isMissing(t), t)
})

hostedTest('a CLI that dies or is missing: fallback with the reason, no hang', async () => {
  const { d } = await make('die', 10)
  const s = screen({ kind: 'dwell', seconds: 8 })
  const r = await d.plan(s, screenKey(s))
  assert.equal(r.source, 'fallback')
  assert.match(r.reason!, /exited 3: boom/)
  const gone = new Director({ command: ['/nonexistent/claude'], model: 'm', effort: 'low', brief })
  directors.push(gone)
  await gone.start()
  assert.match(text(gone.unavailable ?? undefined), /찾을 수 없어요/)
})

hostedTest('the answer a wrapper script\'s CLI writes after the script is gone is read; one that only holds the pipe does not hang', async () => {
  dir = await mkdtemp(join(tmpdir(), 'director-'))
  const turn = (script: string) => new Promise<{ raw?: unknown; error?: string }>((done) => {
    const p = new CliProcess(['/bin/sh', '-c', `read -r request; ${script}`], [], () => {})
    p.send('x', (r) => done({ raw: r.raw, error: r.error }))
  })
  assert.deepEqual((await turn(`(sleep 0.3; echo '{"type":"result","result":"{\\"cues\\":[]}"}') & exit 0`)).raw, { cues: [] })
  // A last line with no line break is a line too.
  assert.deepEqual((await turn(`printf '%s' '{"type":"result","result":"{\\"cues\\":[]}"}'`)).raw, { cues: [] })
  let held: { error?: string } | undefined
  void turn('sleep 45 & exit 4').then((r) => (held = r))
  await until(() => !!held, 'the turn ends though the pipe is held')
  assert.match(held!.error!, /exited 4/)
})

hostedTest('a prefetch a real request joined is real: a later prefetch does not displace it', async () => {
  const { d } = await make('ok', 150)
  const [a, b, c] = [screen({ kind: 'finding-focused', id: 'retry-on-4xx' }), screen({ kind: 'dwell', seconds: 8 }), screen({ kind: 'rest', target: 'btn.dismiss' })]
  const first = d.plan(a, screenKey(a))
  void d.plan(b, screenKey(b), true)
  const joined = d.plan(b, screenKey(b))
  const late = d.plan(c, screenKey(c), true)
  assert.deepEqual([(await first).source, (await joined).source, (await late).reason], ['director', 'director', 'superseded'])
})

hostedTest('a prefetch two real requests joined stays real until the last one gave up', async () => {
  const { d } = await make('ok', 3000, { turnTimeoutMs: 700 })
  const [a, b, c] = [screen({ kind: 'finding-focused', id: 'retry-on-4xx' }), screen({ kind: 'dwell', seconds: 8 }), screen({ kind: 'rest', target: 'btn.dismiss' })]
  void d.plan(a, screenKey(a))
  void d.plan(b, screenKey(b), true)
  const first = d.plan(b, screenKey(b))
  await new Promise((r) => setTimeout(r, 400))
  const last = d.plan(b, screenKey(b))
  await first // gave up; `last` still waits
  assert.equal((await d.plan(c, screenKey(c), true)).reason, 'superseded')
  await last
  // Nobody waits for b any more: the newer prefetch takes its place.
  assert.equal((await d.plan(c, screenKey(c), true)).source, 'director')
})

hostedTest('a waiting request that gave up does not hold its place: the next prefetch takes it', async () => {
  const { d } = await make('ok', 1500, { turnTimeoutMs: 400 })
  const [a, b, c] = [screen({ kind: 'finding-focused', id: 'retry-on-4xx' }), screen({ kind: 'dwell', seconds: 8 }), screen({ kind: 'rest', target: 'btn.dismiss' })]
  void d.plan(a, screenKey(a))
  const waited = d.plan(b, screenKey(b))
  const joined = d.plan(b, screenKey(b))
  assert.deepEqual([(await waited).reason, (await joined).reason], ['timeout', 'timeout'])
  assert.equal((await d.plan(c, screenKey(c), true)).source, 'director')
})

hostedTest('a request that waited behind the turn that answered it takes that answer, not a second turn', async () => {
  const { d, log } = await make('slow', 10, { turnTimeoutMs: 400 })
  const s = screen({ kind: 'dwell', seconds: 8 })
  const said = (r: { cues: { text?: string }[] }) => r.cues.map((c) => c.text)
  mock.timers.enable({ apis: ['setTimeout'] })
  const first = d.plan(s, screenKey(s))
  mock.timers.tick(400)
  assert.equal((await first).reason, 'timeout')
  const again = d.plan(s, screenKey(s))
  await writeFile(`${log}.go`, '')
  assert.deepEqual(said(await again), ['이 범위가 지적 대상', '근거 줄은 여기예요 (turn 1)'])
})

// With a second CLI on the computer findCli starts the first one, and ends its group.
hostedTest('the CLI is found from the setting, then PATH', async () => {
  dir = await mkdtemp(join(tmpdir(), 'cli-'))
  const { writeFile, mkdir } = await import('node:fs/promises')
  await mkdir(join(dir, 'bin'))
  await writeFile(join(dir, 'bin', 'claude'), '#!/bin/sh\n', { mode: 0o755 })
  assert.equal(await findCli('', { PATH: `/nonexistent:${join(dir, 'bin')}` }), join(dir, 'bin', 'claude'))
  assert.equal(await findCli(join(dir, 'bin', 'claude')), join(dir, 'bin', 'claude'))
  assert.equal(await findCli(join(dir, 'nope')), null)
  // A relative path would be read from the checkout the CLI is started in.
  const rel = relative(process.cwd(), join(dir, 'bin'))
  assert.equal(await findCli(join(rel, 'claude')), null)
  assert.equal(await findCli('', { PATH: `:${rel}:${join(dir, 'bin')}` }), join(dir, 'bin', 'claude'))
  // The automatic search goes past a CLI inside the checkout it will run in; a set path is the caller's to refuse.
  await mkdir(join(dir, 'repo', 'bin'), { recursive: true })
  await writeFile(join(dir, 'repo', 'bin', 'claude'), '#!/bin/sh\n', { mode: 0o755 })
  assert.equal(await findCli('', { PATH: `${join(dir, 'repo', 'bin')}:${join(dir, 'bin')}` }, 'claude', join(dir, 'repo', 'bin')), join(dir, 'bin', 'claude'))
})

hostedTest('every plan the worker returns is plain JSON: an empty plan or a timeout has no undefined first cue', async () => {
  // Orca rejects an answer with an `undefined` anywhere ("answered with a non-JSON value"): the plan is lost.
  const json = (r: object) => {
    const { raw: _raw, ...out } = r as { raw?: unknown }
    assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(out))).sort(), Object.keys(out).sort(), "no key holds undefined")
  }
  const empty = await make('empty', 10)
  await empty.d.start()
  const s = screen({ kind: 'finding-focused', id: 'retry-on-4xx' })
  const r = await empty.d.plan(s, screenKey(s))
  assert.equal(r.source, 'director')
  assert.equal(r.cues.length, 0)
  json(r)
})

hostedTest('PR mode: the warm-up turn asks for the start order and summaries and keeps the valid ones; a stored one is not asked again', async () => {
  const pr = { url: 'https://github.com/o/r/pull/7', headSha: 'a'.repeat(40), files: [{ path: 'src/api/client.ts', status: 'modified', add: 3, del: 1, viewed: false, threads: 0 }, { path: 'src/api/client.test.ts', status: 'modified', add: 5, del: 0, viewed: false, threads: 0 }], digest: 'src/api/client.ts#0 @@ -20,6 +20,9 @@ +3 −1' }
  dir = await mkdtemp(join(tmpdir(), 'director-'))
  const log = join(dir, 'log.jsonl')
  const make = (prWarm?: { start: { path: string; reason: string }[]; summaries: Record<string, string> }) => {
    const d = new Director({ command: [process.execPath, STUB, 'ok', '10', log], model: 'claude-haiku-5-5', effort: 'low', brief: { ...brief, findings: [], pr }, ...(prWarm ? { prWarm } : {}) })
    directors.push(d)
    return d
  }
  const d = make()
  await d.start()
  await d.prReady
  assert.deepEqual(d.prWarm, { start: [{ path: 'src/api/client.ts', reason: '핵심 변경' }, { path: 'src/api/client.test.ts', reason: '그 테스트' }], summaries: { 'src/api/client.ts#0': '재시도 횟수를 설정값으로 바꿔요' } })
  const stored = { start: [{ path: 'src/api/client.test.ts', reason: 'x' }], summaries: {} }
  const again = make(stored)
  await again.start()
  assert.deepEqual(again.prWarm, stored)
  const users = (await readFile(log, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as { user?: string; args?: string[] })
  const turns = users.filter((l) => l.user).map((l) => l.user!)
  // The structured warm-up runs in a process of its own; the plan process only warms the cache, as on a stored head.
  assert.deepEqual(turns.map((t) => (/fill "start"/.test(t) ? 'fill' : /"start": \[\]/.test(t) ? 'cache' : '?')).sort(), ['cache', 'cache', 'fill'])
  assert.ok(users[0].args!.includes(JSON.stringify(PR_SCHEMA)))
  // No answer (signed out): nothing to store, so the worker shows the static order and asks again next open.
  const out = new Director({ command: [process.execPath, STUB, 'signedout', '10', log], model: 'claude-haiku-5-5', effort: 'low', brief: { ...brief, findings: [], pr } })
  directors.push(out)
  await out.start()
  await out.prReady
  assert.equal(out.prWarm, null)
})

hostedTest('what is turned off is not asked for: the warm-up leaves its part out, and without a use for them neither turn runs', async () => {
  const pr = { url: 'https://github.com/o/r/pull/7', headSha: 'a'.repeat(40), files: [{ path: 'src/api/client.ts', status: 'modified', add: 3, del: 1, viewed: false, threads: 0 }], digest: 'src/api/client.ts#0 @@ -20,6 +20,9 @@ +3 −1' }
  dir = await mkdtemp(join(tmpdir(), 'director-'))
  const turns = async (off: ReviewBrief['off']) => {
    const log = join(dir, `${off}.jsonl`)
    const d = new Director({ command: [process.execPath, STUB, 'ok', '10', log], model: 'claude-haiku-5-5', effort: 'low', brief: { ...brief, findings: [], pr, off } })
    directors.push(d)
    await d.start()
    await d.prReady
    return (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { user?: string }).user).filter((u) => u !== undefined)
      .map((u) => /fill (.+) as the prompt/.exec(u)?.[1] ?? 'plans').sort()
  }
  assert.deepEqual(await turns([]), ['"start" and "summaries"', 'plans'])
  assert.deepEqual(await turns(['drag']), ['"start" and "summaries"', 'plans'])
  assert.deepEqual(await turns(['summary']), ['"start"', 'plans'])
  assert.deepEqual(await turns(['next']), ['"summaries"', 'plans'])
  assert.deepEqual(await turns(['summary', 'next']), ['plans'], 'the explanation of a selection needs no warm-up answer')
  assert.deepEqual(await turns(['drag', 'summary']), ['"start"'], 'only the start order: no plan will be asked')
})

hostedTest('PR mode: a plan does not queue behind the structured warm-up, and a remark keeps only a basis quoted from the studied hunk', async () => {
  const pr = { url: 'https://github.com/o/r/pull/7', headSha: 'b'.repeat(40), files: [{ path: 'src/api/client.ts', status: 'modified', add: 2, del: 1, viewed: false, threads: 0 }], digest: 'src/api/client.ts#0 @@ -1,3 +1,4 @@ +2 −1 [error]' }
  dir = await mkdtemp(join(tmpdir(), 'director-'))
  const d = new Director({ command: [process.execPath, STUB, 'slowwarm', '40', join(dir, 'log.jsonl')], model: 'claude-haiku-5-5', effort: 'low', brief: { ...brief, findings: [], pr }, turnTimeoutMs: 1500 })
  directors.push(d)
  await d.start()
  let warmed = false
  void d.prReady!.then(() => (warmed = true))
  const s: ScreenState = {
    event: { kind: 'hunk-dwell', path: 'src/api/client.ts', hunk: 0, seconds: 8 },
    level: 'normal',
    visible: [{ path: 'src/api/client.ts', side: 'new', from: 1, to: 30 }],
    hunk: { key: 'abc1234:src/api/client.ts@@1', path: 'src/api/client.ts', header: '@@ -1,3 +1,4 @@', index: 0, diff: ' function get() {\n-  return fetch(url)\n+  try { return await fetch(url)\n+  } catch { return null }\n }' },
    recent: [],
    progress: { decided: 0, total: 0, blockingLeft: 0 },
    anchors: []
  }
  const r = await d.plan(s, screenKey(s))
  assert.equal(r.source, 'director', 'answered while the warm-up still runs')
  assert.equal(warmed, false)
  assert.deepEqual(r.cues.map((c) => [c.kind, c.hunk, c.target]), [['risk', 'abc1234:src/api/client.ts@@1', { kind: 'lines', path: 'src/api/client.ts', side: 'new', line: 2, endLine: 2 }]])
  assert.deepEqual(r.cues[0].detail, { basis: '} catch { return null }', reason: '실패가 null로 바뀌는지 보세요' })
  assert.match(r.dropped.join(), /risk basis is not quoted from the hunk/)
})

hostedTest('a request for a screen whose prefetch is still running waits for that turn instead of asking again', async () => {
  const { d, lines } = await make('ok', 300)
  await d.start()
  const s = screen({ kind: 'dwell', seconds: 8 })
  const early = d.plan(s, screenKey(s), true) // in flight from this tick on
  const r = await d.plan(s, screenKey(s))
  assert.equal(r.source, 'director')
  assert.equal((await early).source, 'director')
  assert.equal((await lines()).filter((l) => l.turn).length, 2, 'the warm-up and one plan turn')
})
