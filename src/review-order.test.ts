import { assert, test } from 'orca/testing'
import type { ReviewFile } from './format'
import { bundlesOf, refineOrder, requestOrder, ruleOrder } from './panel-model'

const core = 'src/quote.ts'
const api = 'src/types.ts'
const ui = 'src/views/Quote.tsx'
const tests = 'src/quote.test.ts'
const files: ReviewFile[] = [
  { path: ui, hunks: [{ header: '', lines: [{ type: 'ctx', text: "import { quote } from '../quote'" }, { type: 'add', text: 'quote()' }] }] },
  { path: tests }, { path: core }, { path: api },
  { path: 'pnpm-lock.yaml' },
  { path: 'src/generated/client.ts' },
  { path: 'src/new.ts', note: 'renamed', previousPath: 'src/old.ts' },
  { path: 'src/exports.ts', hunks: [{ header: '', lines: [{ type: 'add', text: "import './quote'" }] }] }
]

test('orders a PR diff without consulting a checkout', () => {
  const order = ruleOrder(files, 'en')
  assert.deepEqual(order.steps.map(({ paths }) => paths), [
    [api], [core], [ui], [tests], ['pnpm-lock.yaml', 'src/generated/client.ts', 'src/new.ts', 'src/exports.ts']
  ])
  assert.deepEqual(order.relations, [[core, ui], [core, 'src/exports.ts']])
})

test('an import outside the repository does not link to a similarly named changed file', () => {
  const order = ruleOrder([
    { path: 'quote.ts' },
    { path: 'src/app.ts', hunks: [{ header: '', lines: [{ type: 'add', text: "import { quote } from '../../quote'" }] }] }
  ], 'en')
  assert.deepEqual(order.relations, [])
})

test('unknown and duplicate paths are ignored, missing files stay in their rule group, relations require diff evidence', () => {
  const result = refineOrder(ruleOrder(files, 'en'), {
    steps: [{ id: 0, paths: ['missing.ts', ui, ui] }, { id: 1, paths: [ui] }],
    relations: [{ from: api, to: tests }, { from: core, to: ui }]
  }, new Set())
  assert.deepEqual(result.steps.slice(0, 4).map(({ paths }) => paths), [[api, ui], [core], [tests], ['pnpm-lock.yaml', 'src/generated/client.ts', 'src/new.ts', 'src/exports.ts']])
  assert.deepEqual(result.relations, [[core, ui]])
})

test('a late model answer reads the current seen state and preserves those positions', async () => {
  const other = 'src/price.ts'
  const later = 'src/confirm.test.ts'
  const base = ruleOrder([...files, { path: other }, { path: later }], 'en')
  const pinned = new Set([core])
  const result = await requestOrder(base, async () => {
    pinned.add(ui)
    return { steps: [{ id: 1, paths: [other, ui, core] }, { id: 0, paths: [core, later] }] }
  }, () => pinned)
  assert.deepEqual(result.steps.slice(0, 4).map(({ paths }) => paths), [[api], [core, other], [ui], [tests, later]])
})

test('a failed model call leaves the rule order visible', async () => {
  const base = ruleOrder(files, 'ko')
  const result = await requestOrder(base, () => Promise.reject(new Error('timeout')), () => new Set())
  assert.equal(result.steps[0]?.name, '타입·API')
  assert.equal(result.steps[0]?.paths[0], api)
  assert.equal(result.steps[4]?.paths.length, 4)
})

test('48 files retain folder bundles within five steps', () => {
  const big = Array.from({ length: 48 }, (_, i) => ({ path: `src/views/feature${i % 4}/Screen${i}.tsx` }))
  const order = ruleOrder(big, 'en')
  assert.deepEqual(order.steps.map(({ id }) => id), [2])
  assert.deepEqual(bundlesOf(order.steps[0]!, order).map(({ name, paths }) => [name, paths.length]), [
    ['src/views/feature0/', 12], ['src/views/feature1/', 12], ['src/views/feature2/', 12], ['src/views/feature3/', 12]
  ])
})
