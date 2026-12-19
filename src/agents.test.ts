import { assert, test } from 'orca/testing'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { agentOf, migrateModel, RECOMMENDED, resolveAgent, resolveModel } from './agents'
import { codexArgs, CodexProcess, dropNulls, strictSchema } from './agents'
import { STEPS_SCHEMA } from './explainer'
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
  assert.deepEqual(codexArgs({ effort: 'low' }, '/s.json').filter((a) => a === '--model'), [], 'recommended: no --model, codex picks')
  assert.ok(codexArgs({ model: 'gpt-x', effort: 'high', cwd: '/w' }, '/s.json').join(' ').includes('--model gpt-x -c model_reasoning_effort="high" --output-schema /s.json --cd /w -'))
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
  const f = await new Promise<{ error?: string }>((done) => p.send('FAIL', done))
  assert.equal(f.error, 'model not found')
  const gone = await new Promise<{ error?: string }>((done) => new CodexProcess([process.execPath, stub], { system: 'S', schema: { type: 'object' }, effort: 'low' }).send('GONE', done))
  assert.equal(gone.error, 'codex exited 1: Reconnecting... 1/5 (stream disconnected before completion)')
  assert.equal(p.exit, null, 'a turn ending is not the process failing')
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
