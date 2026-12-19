import { assert, test } from 'orca/testing'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { agentOf, migrateModel, RECOMMENDED, resolveAgent, resolveModel } from './agents'
import { codexArgs, CodexProcess, dropNulls, strictSchema } from './agents'
import { cliProblem, STEPS_SCHEMA } from './explainer'
import { VERDICT_SCHEMA } from './investigator'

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

test('codex runner: one `codex exec --json` per turn, prompt on stdin, the schema as a file, tokens to the cost meter', async () => {
  assert.deepEqual(codexArgs({ effort: 'low' }, '/s.json', []).filter((a) => a === '--model'), [], 'recommended: no --model, codex picks')
  assert.ok(codexArgs({ model: 'gpt-x', effort: 'high', cwd: '/' }, '/s.json', []).join(' ').endsWith(`--output-schema /s.json --cd ${resolve('/')} -`))
  assert.ok(codexArgs({ model: 'gpt-x', effort: 'high', cwd: '/' }, '/s.json', []).join(' ').includes('--model gpt-x -c model_reasoning_effort="high"'))
  const stub = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
  const usage: unknown[] = []
  const progress: unknown[] = []
  const p = new CodexProcess([process.execPath, stub], { system: 'SYSTEM', schema: { type: 'object' }, effort: 'low', onUsage: (u) => usage.push(u) })
  let warmed = false
  p.send('warm', () => (warmed = true), undefined, undefined, true)
  assert.ok(warmed && p.turns === 0, 'the warm-up turn is skipped')
  const r = await new Promise<{ raw?: unknown; error?: string }>((done) => p.send('the question', done, undefined, (c) => progress.push(...c)))
  const raw = r.raw as { args: string[]; prompt: string }
  assert.equal(r.error, undefined)
  assert.ok(raw.args.includes('--output-schema') && raw.args.includes('read-only'))
  assert.match(raw.prompt, /^SYSTEM\n\n---\n\nthe question/)
  assert.deepEqual((usage[0] as { models: { input: number; output: number; cacheRead: number; costUsd: number }[] }).models.map((m) => [m.input, m.output, m.cacheRead, m.costUsd]), [[200, 20, 800, 0]])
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
  const cut = `[ "$0" = mcp ] && echo '[]' && exit; printf '%s\\n%s' '{"type":"item.completed","item":{"type":"agent_message","text":"{\\"ok\\":1}"}}' '{"type":"turn.completed"}'`
  const c = await new Promise<{ raw?: unknown; error?: string }>((done) => new CodexProcess(['/bin/sh', '-c', cut], { system: 'S', schema: { type: 'object' }, effort: 'low' }).send('q', done))
  assert.deepEqual([c.raw, c.error], [{ ok: 1 }, undefined])
})

test('codex runner: every folder of the checkout is untrusted, by its real path, its skills are not listed, and commands still run without asking', async () => {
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

test('codex runner: no MCP server, app, plugin, rule or program of the person runs in a turn; their names not read, no turn', async () => {
  const stub = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
  const run = (command: string[], cwd?: string) => new Promise<{ raw?: unknown; error?: string }>((done) => new CodexProcess(command, { system: 'S', schema: { type: 'object' }, effort: 'low', cwd }).send('q', done))
  const { args } = (await run([process.execPath, stub], tmpdir())).raw as { args: string[] }
  assert.ok(args.includes('mcp_servers={"docs"={enabled=false},"we.ird \\"na\\\\me"={enabled=false}}'), args.join(' '))
  for (const off of ['features.apps=false', 'features.plugins=false', 'features.hooks=false', 'features.multi_agent=false', 'features.multi_agent_v2=false', 'features.image_generation=false', 'features.memories=false', 'features.connectors=false', 'features.codex_hooks=false', 'features.collab=false', 'features.imagegenext=false', 'features.memory_tool=false', 'notify=[]', 'web_search="cached"']) assert.equal(args[args.indexOf(off) - 1], '-c', off)
  assert.ok(args.includes('--ignore-rules'))
  const explain = (await run([process.execPath, stub])).raw as { args: string[] }
  assert.ok(explain.args.includes('web_search="disabled"'))
  // Each answers a turn that is started: only the list is bad.
  const turn = `printf '%s\\n' '{"type":"item.completed","item":{"type":"agent_message","text":"{}"}}' '{"type":"turn.completed"}'`
  for (const list of ['echo "bad config" >&2; exit 1', 'echo "[]"; exit 1', 'echo "No MCP servers"', 'echo "[{}]"', 'echo "{}"']) {
    const r = await run(['/bin/sh', '-c', `if [ "$0" = mcp ]; then ${list}; else ${turn}; fi`])
    assert.equal(r.raw, undefined, list)
    assert.match(cliProblem(r.error!, '/bin/codex'), /^\u2063i18n:cli\.mcpList/, list)
  }
  // A TOML error quotes the config's line: its token stays out of the message.
  const quoted = await run(['/bin/sh', '-c', `printf 'parse error at line 3\\n  |\\n3 | env = { TOKEN = "sk-secret"\\n  | ^\\nunclosed table\\n' >&2; exit 1`])
  assert.equal(quoted.error, '\u2063i18n:cli.mcpList{"error":"parse error at line 3 unclosed table"}')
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
