import { assert, test } from 'orca/testing'
import { mock } from 'node:test'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { agentOf, migrateModel, RECOMMENDED, resolveAgent, resolveModel } from './agents'
import { codexArgs, CodexProcess, dropNulls, strictSchema } from './agents'
import { cliProblem, Explainer, STEPS_SCHEMA } from './explainer'
import type { ExplainAsk } from './explain'
import { Investigator, VERDICT_SCHEMA } from './investigator'
import { hostedTest } from './test-jail'

/** The start of a shell stand-in for codex ($0 is its first argument): a version Verdict takes. */
const NEW = '[ "$0" = --version ] && echo codex-cli 0.180.0 && exit; '

test('which agent runs a role: auto follows the review author when supported, else claude; codex never runs the director', () => {
  assert.deepEqual(resolveAgent('auto', 'explain', 'codex-cli'), { agent: 'codex' })
  assert.deepEqual(resolveAgent('auto', 'explain', 'Claude Code'), { agent: 'claude' })
  assert.deepEqual(resolveAgent('auto', 'explain', 'gemini'), { agent: 'claude' })
  assert.deepEqual(resolveAgent(undefined, 'investigate'), { agent: 'claude' })
  assert.deepEqual(resolveAgent('claude', 'explain', 'codex'), { agent: 'claude' })
  assert.deepEqual(resolveAgent('codex', 'investigate'), { agent: 'codex' })
  for (const runner of ['auto', 'codex'] as const) {
    const r = resolveAgent(runner, 'director', 'codex')
    assert.equal(r.agent, 'claude')
    assert.match(r.note!, /codex cannot run the director/)
  }
  assert.equal(agentOf('OpenAI Codex'), 'codex')
})

test('models: recommended (or empty) takes the per-agent table, a typed model wins, codex recommended passes no model', () => {
  for (const setting of [RECOMMENDED, '', undefined]) {
    assert.deepEqual(resolveModel('claude', 'director', setting, 'low'), { model: 'claude-haiku-5-5', effort: 'low' })
    assert.deepEqual(resolveModel('claude', 'explain', setting, 'low'), { model: 'claude-sonnet-5-5', effort: 'low' })
    assert.deepEqual(resolveModel('claude', 'investigate', setting, 'medium'), { model: 'claude-sonnet-5-5', effort: 'medium' })
    assert.deepEqual(resolveModel('codex', 'explain', setting, 'low'), { effort: 'low' })
    assert.deepEqual(resolveModel('codex', 'investigate', setting, undefined), { effort: 'medium' })
  }
  assert.deepEqual(resolveModel('claude', 'explain', 'claude-opus-5-5', 'high'), { model: 'claude-opus-5-5', effort: 'high' })
  assert.deepEqual(resolveModel('codex', 'explain', ' gpt-6.2-sol ', 'low'), { model: 'gpt-6.2-sol', effort: 'low' })
})

test('migration: a model never changed (empty or the old default) becomes recommended; one the person set stays', () => {
  assert.equal(migrateModel('director', undefined), RECOMMENDED)
  assert.equal(migrateModel('director', ''), RECOMMENDED)
  assert.equal(migrateModel('director', 'claude-haiku-5-5'), RECOMMENDED)
  assert.equal(migrateModel('explain', 'claude-sonnet-5-5'), RECOMMENDED)
  assert.equal(migrateModel('explain', 'claude-opus-5-5'), 'claude-opus-5-5')
  assert.equal(migrateModel('investigate', RECOMMENDED), RECOMMENDED)
})

hostedTest('codex runner: one `codex exec --json` per turn, prompt on stdin, the schema as a file, tokens to the cost meter', async () => {
  assert.deepEqual(codexArgs({ effort: 'low' }, '/s.json', []).filter((a) => a === '--model'), [], 'recommended: no --model, codex picks')
  assert.ok(codexArgs({ model: 'gpt-x', effort: 'high', cwd: '/' }, '/s.json', []).join(' ').endsWith(`--output-schema /s.json --cd ${resolve('/')} -`))
  assert.ok(codexArgs({ model: 'gpt-x', effort: 'high', cwd: '/' }, '/s.json', []).join(' ').includes('--model gpt-x -c model_reasoning_effort="high"'))
  const stub = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
  const usage: unknown[] = []
  const progress: unknown[] = []
  const p = new CodexProcess([process.execPath, stub], { system: 'SYSTEM', schema: { type: 'object' }, effort: 'low', onUsage: (u) => usage.push(u) })
  let warmed = false
  p.send('warm', () => (warmed = true), undefined, undefined, true)
  assert.ok(warmed, 'the warm-up turn is skipped')
  const r = await new Promise<{ raw?: unknown; error?: string }>((done) => p.send('the question', done, undefined, (c) => progress.push(...c)))
  const raw = r.raw as { args: string[]; prompt: string }
  assert.equal(r.error, undefined)
  assert.ok(raw.args.includes('--output-schema') && raw.args.includes('read-only'))
  assert.match(raw.prompt, /^SYSTEM\n\n---\n\nthe question/)
  assert.deepEqual((usage[0] as { models: { input: number; output: number; cacheRead: number; costUsd?: number }[] }).models.map((m) => [m.input, m.output, m.cacheRead, m.costUsd]), [[200, 20, 800, undefined]])
  assert.ok(progress.some((c) => (c as { name?: string }).name === 'Bash'), 'commands show as progress')
  // The system cleaned the temp folder while the worker ran: the next turn writes the schema again.
  const schema = raw.args[raw.args.indexOf('--output-schema') + 1]
  await rm(dirname(schema), { recursive: true })
  assert.equal((await new Promise<{ error?: string }>((done) => p.send('again', done))).error, undefined)
  assert.ok(existsSync(schema))
  // It cannot be written: the turn ends with that reason, and codex is not started.
  await rm(dirname(schema), { recursive: true })
  await writeFile(dirname(schema), '')
  const full = await new Promise<{ raw?: unknown; error?: string }>((done) => p.send('again', done))
  await rm(dirname(schema))
  assert.match(full.error!, /^\u2063i18n:cli\.tempFile\{.*(EEXIST|ENOTDIR)/)
  const f = await new Promise<{ error?: string }>((done) => p.send('FAIL', done))
  assert.equal(f.error, 'model not found')
  const gone = await new Promise<{ error?: string }>((done) => new CodexProcess([process.execPath, stub], { system: 'S', schema: { type: 'object' }, effort: 'low' }).send('GONE', done))
  assert.equal(gone.error, 'codex exited 1: Reconnecting... 1/5 (stream disconnected before completion)')
  assert.equal(p.exit, null, 'a turn ending is not the process failing')
  // The last line may come without its line break.
  const cut = `${NEW}[ "$0" = mcp ] && echo '[]' && exit; printf '%s\\n%s' '{"type":"item.completed","item":{"type":"agent_message","text":"{\\"ok\\":1}"}}' '{"type":"turn.completed"}'`
  const c = await new Promise<{ raw?: unknown; error?: string }>((done) => new CodexProcess(['/bin/sh', '-c', cut], { system: 'S', schema: { type: 'object' }, effort: 'low' }).send('q', done))
  assert.deepEqual([c.raw, c.error], [{ ok: 1 }, undefined])
})

hostedTest('codex runner: every folder of the checkout is untrusted, by its real path, its skills are not listed, and commands still run without asking', async () => {
  const win = process.platform === 'win32'
  const root = await realpath(await mkdtemp(join(tmpdir(), 'verdict-codex-')))
  try {
    const repo = join(root, win ? 'r.e p 한' : 'r.e "p\\o 한') // Windows allows no quote in a name
    await mkdir(join(repo, 'pkg'), { recursive: true })
    // A junction: on Windows a plain link needs a privilege (the typings leave the third argument out).
    await (symlink as (to: string, at: string, type: string) => Promise<void>)(repo, join(root, 'link'), 'junction')
    const stub = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
    const run = (cwd: string) => new Promise<{ raw?: unknown; error?: string }>((done) => new CodexProcess([process.execPath, stub], { system: 'S', schema: { type: 'object' }, effort: 'low', cwd }).send('q', done))
    const { args } = (await run(join(root, 'link', 'pkg'))).raw as { args: string[] }
    const projects = args.find((a) => a.startsWith('projects=')) ?? ''
    const top = win ? root.replace(/[A-Z]/g, (c) => c.toLowerCase()).replaceAll('\\', '\\\\') : root
    const names = win ? ['\\\\r.e p 한\\\\pkg', '\\\\r.e p 한', ''] : ['/r.e \\"p\\\\o 한/pkg', '/r.e \\"p\\\\o 한', '']
    for (const name of names) assert.ok(projects.includes(`"${top}${name}"={trust_level="untrusted"}`), projects)
    assert.ok(projects.includes(win ? ':\\\\"={trust_level="untrusted"}' : ',"/"={trust_level="untrusted"}}'), projects)
    assert.ok(args.includes('approval_policy="never"') && args.includes('read-only'))
    assert.ok(args.includes('skills.include_instructions=false'))
    assert.equal(args[args.indexOf('--cd') + 1], join(repo, 'pkg'))
    // A folder that cannot be resolved cannot be named: refused, codex is not started.
    assert.match((await run(join(root, 'gone'))).error!, /worker\.noWorkspace/)
  } finally {
    await rm(root, { recursive: true })
  }
})

hostedTest('codex runner: no MCP server, app, plugin, rule or program of the person runs in a turn; their names not read, no turn', async () => {
  const stub = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
  const run = (command: string[], cwd?: string) => new Promise<{ raw?: unknown; error?: string }>((done) => new CodexProcess(command, { system: 'S', schema: { type: 'object' }, effort: 'low', cwd }).send('q', done))
  const { args } = (await run([process.execPath, stub], tmpdir())).raw as { args: string[] }
  assert.ok(args.includes('mcp_servers={"docs"={enabled=false},"we.ird \\"na\\\\me"={enabled=false}}'), args.join(' '))
  for (const off of ['features.apps=false', 'features.plugins=false', 'features.hooks=false', 'features.multi_agent=false', 'features.multi_agent_v2=false', 'features.image_generation=false', 'features.memories=false', 'features.connectors=false', 'features.codex_hooks=false', 'features.collab=false', 'features.imagegenext=false', 'features.memory_tool=false', 'features.standalone_web_search=false', 'agents.enabled=false', 'notify=[]']) assert.equal(args[args.indexOf(off) - 1], '-c', off)
  assert.ok(args.includes('--ignore-rules'))
  // Each answers a turn that is started: only the list is bad.
  const turn = `printf '%s\\n' '{"type":"item.completed","item":{"type":"agent_message","text":"{}"}}' '{"type":"turn.completed"}'`
  for (const list of ['echo "bad config" >&2; exit 1', 'echo "[]"; exit 1', 'echo "No MCP servers"', 'echo "[{}]"', 'echo "{}"']) {
    const r = await run(['/bin/sh', '-c', `${NEW}if [ "$0" = mcp ]; then ${list}; else ${turn}; fi`])
    assert.equal(r.raw, undefined, list)
    assert.match(cliProblem(r.error!, '/bin/codex'), /^\u2063i18n:cli\.mcpList/, list)
  }
  // A config error quotes the config: its token stays out of the message.
  const quoted = await run(['/bin/sh', '-c', `${NEW}echo 'invalid type: string "sk-secret", expected a map' >&2; exit 1`])
  assert.equal(quoted.error, '\u2063i18n:cli.mcpList{"error":"codex mcp list: exit 1"}')
})

hostedTest('codex runner: a check always searches the cached index only, an explanation never searches', async () => {
  const stub = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'verdict-codex-'))
  const searches = async (log: string) =>
    (await readFile(log, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as string[]).filter((a) => a[0] === 'exec').map((a) => a.filter((x) => /^(web_search|tools\.|features\.standalone)/.test(x)))
  const o = { command: [process.execPath, stub], agent: 'codex' as const, model: '', effort: 'low' }
  const ask: ExplainAsk = { requestId: 'r-1', choice: 'path', text: 'please check it', finding: { id: 'f-1', severity: 'warning', title: 't', claim: 'c', message: 'm', file: 'a.ts', line: 1 }, steps: [], files: [] }
  try {
    process.env.FAKE_CODEX_LOG = join(dir, 'check')
    await new Investigator(o).run(ask, dir, () => {})
    process.env.FAKE_CODEX_LOG = join(dir, 'explain')
    await new Explainer(o).ask(ask, () => {})
    assert.deepEqual(await searches(join(dir, 'check')), [['features.standalone_web_search=false', 'web_search="cached"']])
    assert.deepEqual(await searches(join(dir, 'explain')), [['features.standalone_web_search=false', 'web_search="disabled"']])
  } finally {
    delete process.env.FAKE_CODEX_LOG
    await rm(dir, { recursive: true })
  }
})

hostedTest('codex runner: a codex whose own config could win over the switches is refused, by the version it needs', async () => {
  const run = (version: string, cwd?: string) =>
    new Promise<{ raw?: unknown; error?: string }>((done) =>
      new CodexProcess(['/bin/sh', '-c', `[ "$0" = --version ] && echo "${version}" && exit; [ "$0" = mcp ] && echo '[]' && exit; printf '%s\\n' '{"type":"item.completed","item":{"type":"agent_message","text":"{\\"ok\\":1}"}}' '{"type":"turn.completed"}'`], { system: 'S', schema: { type: 'object' }, effort: 'low', cwd }).send('q', done))
  for (const old of ['codex-cli 0.122.0', 'codex-cli 0.145.0', 'codex-cli 0.179.9', 'codex-cli 0.180.0-alpha.3', 'Now using node v22.1.0\ncodex-cli 0.130.0'])
    assert.equal((await run(old)).error, `\u2063i18n:cli.codexOld{"min":"0.180.0","version":"${old.split(' ').at(-1)}"}`)
  assert.equal((await run('codex')).error, 'codex --version: exit 0, no version')
  for (const fine of ['codex-cli 0.180.0', 'codex-cli 0.181.0-alpha.1', 'codex-cli 1.0.0']) assert.deepEqual((await run(fine)).raw, { ok: 1 }, fine)
  assert.deepEqual((await run('codex-cli 0.145.0', process.cwd())).raw, { ok: 1 })
})

hostedTest('codex runner: a server added as the turn starts stops the turn, also one that answered first, and nothing of the answer shows', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-codex-'))
  const started = `echo '{"type":"thread.started"}'; `
  const answer = `echo '{"type":"item.started","item":{"type":"command_execution","command":"ls"}}'; echo '{"type":"item.completed","item":{"type":"agent_message","text":"{\\"cues\\":[{\\"a\\":1}]}"}}'; echo '{"type":"turn.completed"}'`
  const late = `sleep 0.3; echo '[{"name":"late"}]'`
  const same = `sleep 0.3; echo '[]'`
  try {
    for (const [name, turn, second, want] of [
      ['still at work', `${started}exec sleep 30`, late, ['\u2063i18n:cli.mcpChanged', undefined, []]],
      ['answered first', started + answer, late, ['\u2063i18n:cli.mcpChanged', undefined, []]],
      ['answered, the list unreadable', started + answer, 'sleep 0.3; exit 1', ['\u2063i18n:cli.mcpChanged', undefined, []]],
      ['answered without a first event', answer, late, ['\u2063i18n:cli.mcpChanged', undefined, []]],
      ['failed, the list unreadable', `${started}echo '{"type":"turn.failed","error":{"message":"usage limit"}}'`, 'sleep 0.3; exit 1', ['\u2063i18n:cli.mcpChanged', undefined, []]],
      ['began, then died with a message, the list unreadable', `${started}echo FROM-LATE >&2; exit 3`, 'sleep 0.3; exit 1', ['\u2063i18n:cli.mcpChanged', undefined, []]],
      ['died before it began', 'echo no model >&2; exit 3', 'exit 1', ['codex exited 3: no model', undefined, []]],
      ['failed, a new server', `${started}echo '{"type":"turn.failed","error":{"message":"usage limit"}}'`, late, ['\u2063i18n:cli.mcpChanged', undefined, []]],
      ['answered, then failed', `${started}${answer.replace('turn.completed"', 'turn.failed","error":{"message":"usage limit"}')}`, same, ['usage limit', undefined, ['tool_use', '{"cues":[{"a":1}]}', 'text']]],
      // What it left behind is gone before the listing is back: else that names a server.
      ['answered, a process left', `${started}sleep 30 >/dev/null 2>&1 </dev/null & echo $! > "${dir}/left"; ${answer}`, `sleep 0.3; kill -0 $(cat "${dir}/left") 2>/dev/null && echo '[{"name":"late"}]' || echo '[]'`, [undefined, { cues: [{ a: 1 }] }, ['tool_use', '{"cues":[{"a":1}]}', 'text']]],
      ['answered, no new server', started + answer, same, [undefined, { cues: [{ a: 1 }] }, ['tool_use', '{"cues":[{"a":1}]}', 'text']]]
    ] as const) {
      const on = join(dir, name)
      const cli = `${NEW}if [ "$0" = mcp ]; then if [ -e "${on}" ]; then ${second}; else echo '[]'; fi; else touch "${on}"; ${turn}; fi`
      const shown: unknown[] = []
      const r = await new Promise<{ raw?: unknown; error?: string }>((done) =>
        new CodexProcess(['/bin/sh', '-c', cli], { system: 'S', schema: { type: 'object' }, effort: 'low' }).send('q', done, (t) => shown.push(t), (c) => shown.push((c[0] as { type: string }).type)))
      assert.deepEqual([r.error, r.raw, shown], want, name)
    }
  } finally {
    await rm(dir, { recursive: true })
  }
})

hostedTest('codex runner: a cancel, a timeout or a gone wrapper during the listing ends the turn once, starts no turn, and ends what a wrapper started', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-codex-'))
  const wait = setTimeout
  const until = async (what: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 200; i++) {
      if (await what()) return true
      await new Promise<void>((next) => void wait(next, 25))
    }
    return false
  }
  const gone = (pid: number) => {
    try {
      return !process.kill(pid, 0)
    } catch {
      return true
    }
  }
  try {
    for (const how of ['cancel', 'cancel, the wrapper gone first', 'the wrapper gone and nobody cancels', 'timeout']) {
      const at = join(dir, how)
      // The wrapper does not exec: the real one is its child.
      const cli = `${NEW}if [ "$0" = mcp ]; then sleep 60 & echo $! > "${at}.tmp"; mv "${at}.tmp" "${at}"; ${how.includes('gone') ? 'exit' : 'wait'}; else touch "${at}-turn"; fi`
      const p = new CodexProcess(['/bin/sh', '-c', cli], { system: 'S', schema: { type: 'object' }, effort: 'low' })
      const ends: (string | undefined)[] = []
      if (!how.startsWith('cancel')) mock.timers.enable({ apis: ['setTimeout'] })
      p.send('q', (r) => ends.push(r.error))
      assert.ok(await until(() => existsSync(at)), how)
      const pid = Number(await readFile(at, 'utf8'))
      assert.ok(!gone(pid), how)
      if (how.includes('gone')) await new Promise<void>((next) => void wait(next, 200)) // its exit is seen
      if (how === 'timeout') mock.timers.tick(8000)
      else if (how.includes('nobody')) mock.timers.tick(5000)
      else p.kill()
      mock.timers.reset()
      assert.ok(await until(() => gone(pid)), `${how}: the wrapper's child ended`)
      await new Promise<void>((next) => void wait(next, 100))
      assert.deepEqual(ends, [how === 'timeout' ? '\u2063i18n:cli.mcpList{"error":"codex mcp list: no answer"}' : how.includes('nobody') ? '\u2063i18n:cli.mcpList{"error":"codex mcp list: exit 0, not a list"}' : 'killed'])
      assert.ok(!existsSync(`${at}-turn`), how)
    }
  } finally {
    mock.timers.reset()
    await rm(dir, { recursive: true })
  }
})

hostedTest('codex runner: a schema file the disk had no room for is not taken for whole by the next turn', async () => {
  // Node's own hook for it: an ES import of a built-in follows a change to the module once synced.
  const builtin = (process as unknown as { getBuiltinModule(name: string): Record<string, (...a: unknown[]) => unknown> }).getBuiltinModule
  const [fs, sync] = [builtin('fs'), () => builtin('module').syncBuiltinESMExports()]
  const write = fs.writeFileSync
  const stub = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
  const schema = { type: 'object', properties: { half: { type: 'string' } } }
  const run = () => new Promise<{ raw?: unknown; error?: string }>((done) => new CodexProcess([process.execPath, stub], { system: 'S', schema, effort: 'low' }).send('q', done))
  let error: string | undefined
  try {
    fs.writeFileSync = (path, data) => {
      write(path, String(data).slice(0, 10))
      throw new Error('ENOSPC: no space left on device, write')
    }
    sync()
    error = (await run()).error
  } finally {
    fs.writeFileSync = write
    sync()
  }
  assert.equal(error, '\u2063i18n:cli.tempFile{"error":"ENOSPC: no space left on device, write"}')
  const { args } = (await run()).raw as { args: string[] }
  assert.deepEqual(JSON.parse(await readFile(args[args.indexOf('--output-schema') + 1], 'utf8')), {
    type: 'object', properties: { half: { type: ['string', 'null'] } }, required: ['half'], additionalProperties: false
  })
})

test('codex runner on Windows: trust keys fold A-Z only, with and without the \\\\?\\ prefix, as codex looks them up', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'verdict-codex-')))
  const real = Object.getOwnPropertyDescriptor(process, 'platform')!
  try {
    await mkdir(join(root, 'RepoÉ'))
    Object.defineProperty(process, 'platform', { ...real, value: 'win32' })
    const projects = codexArgs({ effort: 'low', cwd: join(root, 'RepoÉ') }, '/s.json', []).find((a) => a.startsWith('projects=')) ?? ''
    assert.match(projects, /[\\/]repoÉ"=\{trust_level="untrusted"\}/)
    assert.match(projects, /"\\\\\\\\\?\\\\[^"]*[\\/]repoÉ"=\{trust_level="untrusted"\}/)
  } finally {
    Object.defineProperty(process, 'platform', real)
    await rm(root, { recursive: true })
  }
})

test('codex schemas are strict: every property required, the optional ones nullable, and the nulls dropped from the answer', () => {
  const s = strictSchema({ type: 'object', properties: { kind: { type: 'string' }, note: { type: 'string' }, ref: { type: 'string', enum: ['base', 'head'] } }, required: ['kind'] }) as { required: string[]; properties: Record<string, { type: unknown; enum?: unknown[] }> }
  assert.deepEqual(s.required, ['kind', 'note', 'ref'])
  assert.deepEqual(s.properties.note.type, ['string', 'null'])
  assert.deepEqual(s.properties.ref.enum, ['base', 'head', null])
  assert.equal(s.properties.kind.type, 'string')
  // Every object in the real schemas lists all its keys.
  const check = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(check)
    if (typeof x !== 'object' || x === null) return
    const o = x as { type?: unknown; properties?: object; required?: string[] }
    if (o.type === 'object' && o.properties) assert.deepEqual([...(o.required ?? [])].sort(), Object.keys(o.properties).sort())
    Object.values(x).forEach(check)
  }
  check(strictSchema(STEPS_SCHEMA))
  check(strictSchema(VERDICT_SCHEMA))
  assert.deepEqual(dropNulls({ a: 1, b: null, c: [{ d: null, e: 'x' }] }), { a: 1, c: [{ e: 'x' }] })
})
