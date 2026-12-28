// The per-review cost ledger: reading the CLI's result event, adding calls, the storage key, the breakdown.
import { assert, test } from 'orca/testing'
import { addAgentUsage, addCall, agentUsageOf, asLedger, breakdown, emptyLedger, ledgerKey, usageOf, usd } from './cost'
import { Explainer } from './explainer'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallUsage } from './cost'
import { setLocale } from './i18n'
import { hostedTest } from './test-jail'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

// The second turn of a real two-turn `claude -p` process (CLI 2.x), trimmed: total and modelUsage are the
// process's, usage and model_usage_since_last_result this turn's.
const REAL = {
  type: 'result',
  total_cost_usd: 0.00077969,
  duration_ms: 709,
  usage: { input_tokens: 2, cache_creation_input_tokens: 401, cache_read_input_tokens: 3540, output_tokens: 6 },
  modelUsage: { 'claude-haiku-5-5': { inputTokens: 4, outputTokens: 12, cacheReadInputTokens: 4189, cacheCreationInputTokens: 3657, costUSD: 0.00077969 } },
  model_usage_since_last_result: { 'claude-haiku-5-5': { inputTokens: 2, outputTokens: 6, cacheReadInputTokens: 3540, cacheCreationInputTokens: 401, costUSD: 0.0001188 } }
}

test('a turn’s usage is this turn’s, not the process’s running total', () => {
  assert.deepEqual(usageOf(REAL), { models: [{ model: 'claude-haiku-5-5', costUsd: 0.0001188, input: 2, output: 6, cacheRead: 3540, cacheCreation: 401 }], ms: 709 })
  const { model_usage_since_last_result: _, ...older } = REAL
  assert.equal(usageOf(older, 0.00066089)!.models[0].costUsd?.toFixed(7), '0.0001188', 'without the per-turn field: the total’s growth')
  assert.equal(usageOf({ type: 'result', is_error: true, result: 'boom' }), undefined)
})

test('calls add up per source and model; a check’s helper model counts once as a call; warm-ups are counted apart', () => {
  const two: CallUsage = { models: [{ model: 'claude-sonnet-5-5', costUsd: 0.12, input: 10, output: 2700, cacheRead: 66000, cacheCreation: 23000 }, { model: 'claude-haiku-5-5', costUsd: 0.0002, input: 1900, output: 34, cacheRead: 0, cacheCreation: 0 }], ms: 26000 }
  const one: CallUsage = { models: [{ model: 'claude-haiku-5-5', costUsd: 0.0005, input: 2, output: 40, cacheRead: 3000, cacheCreation: 300 }], ms: 900 }
  let l = addCall(emptyLedger(), 'investigate', two)
  l = addCall(l, 'cursor', one, true)
  l = addCall(l, 'cursor', one)
  l = addCall(l, 'cursor·pr', one, true)
  assert.equal(l.by.investigate!['claude-sonnet-5-5'].calls, 1)
  assert.equal(l.by.investigate!['claude-haiku-5-5'].calls, 0, 'the helper model is part of the same call')
  assert.deepEqual([l.by.cursor!['claude-haiku-5-5'].calls, l.by.cursor!['claude-haiku-5-5'].warm, l.by.cursor!['claude-haiku-5-5'].warmUsd], [2, 1, 0.0005])
  const b = breakdown(l, { review: { costUsd: 1.5, inputTokens: 100, cacheReadTokens: 900, outputTokens: 50, model: 'claude-opus-5-5' } })
  assert.equal(usd(b.total), '$1.622')
  assert.deepEqual(b.rows.map((r) => r.label), ['커서 안내', '커서 안내 · PR', '확인', '확인', '리뷰 에이전트'])
  assert.equal(b.rows.find((r) => r.label === '리뷰 에이전트')!.cacheShare, 0.9)
  assert.equal(b.rows[0].cacheShare, 6000 / (4 + 6000 + 600))
})

test('the ledger key is the review id, else stable over title and finding ids in any order; junk reads as empty', () => {
  assert.equal(ledgerKey({ id: 'r1', title: 'x', findings: [] }), 'cost:r1')
  const a = ledgerKey({ title: 'PR 5108', findings: [{ id: 'b' }, { id: 'a' }] })
  assert.equal(a, ledgerKey({ title: 'PR 5108', findings: [{ id: 'a' }, { id: 'b' }] }))
  assert.notEqual(a, ledgerKey({ title: 'PR 5109', findings: [{ id: 'a' }, { id: 'b' }] }))
  assert.match(a, /^cost:t-[a-z0-9]+$/)
  assert.deepEqual(asLedger({ v: 2 }), emptyLedger())
  assert.deepEqual(asLedger(JSON.parse(JSON.stringify(addCall(emptyLedger(), 'explain', { models: [], ms: 1 })))).v, 1)
})

test('agent usage from MCP: numbers checked, reports added up', () => {
  assert.deepEqual(agentUsageOf({ costUsd: 0.5, model: 'claude-opus-5-5' }), { costUsd: 0.5, model: 'claude-opus-5-5' })
  assert.match(agentUsageOf({ costUsd: -1 }) as string, /costUsd/)
  assert.match(agentUsageOf('lots') as string, /object/)
  assert.deepEqual(addAgentUsage({ costUsd: 0.5, outputTokens: 10 }, { costUsd: 0.25, inputTokens: 3 }), { costUsd: 0.75, outputTokens: 10, inputTokens: 3 })
})

test('missing prices stay unknown and a recorded zero stays zero', () => {
  const calls = usageOf({ usage: { output_tokens: 2 } })!
  const l = addCall(emptyLedger(), 'explain', calls)
  const reports = { review: { model: 'fixture-model' }, fix: { costUsd: 0 } }
  assert.deepEqual(breakdown(l, reports).rows.map((row) => row.costUsd), [undefined, undefined, 0])
  assert.equal(usageOf({ total_cost_usd: 0 })?.models[0].costUsd, 0)
  const tokens = { outputTokens: 2 }
  for (const [per, expected] of [
    [{ example: tokens }, [['example', 0.5]]],
    [{ example: tokens, other: tokens }, [['example', undefined], ['other', undefined], [undefined, 0.5]]],
    [{ example: { ...tokens, costUSD: 0 }, other: tokens }, [['example', 0], ['other', undefined]]]
  ] as const) {
    const call = usageOf({ total_cost_usd: 0.75, model_usage_since_last_result: per }, 0.25)!
    const { rows } = breakdown(addCall(emptyLedger(), 'explain', call))
    assert.deepEqual(rows.map((row) => [row.model, row.costUsd]), expected)
  }
})

hostedTest('the CLI process reports each turn’s usage, the warm-up marked', async () => {
  const stub = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url))
  const seen: { cost: number | undefined; warm: boolean }[] = []
  const e = new Explainer({ command: [process.execPath, stub, 'ok', '5', join(tmpdir(), `cost-${Date.now()}.jsonl`)], model: 'claude-sonnet-5-5', effort: 'low' })
  const ask = { requestId: 'r-cost', choice: 'why' as const, finding: { id: 'f', title: 't', severity: 'nit', file: 'src/api/client.ts', line: 8, message: 'm', claim: 'c' }, steps: [], files: [] }
  await e.ask(ask, () => {}, (u, warm) => seen.push({ cost: u.models[0].costUsd, warm }))
  e.close()
  assert.deepEqual(seen, [{ cost: 0.0002, warm: true }, { cost: 0.004, warm: false }])
})
