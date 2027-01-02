import { assert, test } from 'orca/testing'
import type { ReviewFile } from './format'
import { bundlesOf, byReason, fileTreeOf, guidedReason, guideOrder, nextUnseen, refineOrder, requestOrder, restoreReviewOrder, reviewRules, type ReviewOrder, ruleOrder } from './panel-model'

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

test('an app or package folder named after a step does not decide it; a folder that is the word does', () => {
  const step = (path: string) => ruleOrder([{ path }], 'en').steps[0]!.id
  const placed = (paths: string[]) => paths.map(step)
  assert.deepEqual(placed([
    'apps/core-api/src/routes/orders/post.ts', 'apps/core-api/src/domain/order.ts', 'apps/core-api/src/services/order-service.ts', 'apps/core-api/src/order.test.ts'
  ]), [2, 1, 1, 3])
  assert.deepEqual(placed(['packages/ui-kit/src/color.ts', 'apps/text-editor/src/save.ts', 'libs/web-view/index.ts', 'apps/order.types/src/total.ts']), [1, 1, 1, 1])
  assert.deepEqual(placed(['src/api/orders.ts', 'types/order.ts', 'src/__types__/order.ts', 'db/schemas/order.ts', 'src/order.schema.ts', 'src/api.ts', 'src/order-types.ts']), [0, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(placed(['packages/ui/color.ts', 'src/views/order.ts', 'src/order.controller.ts', 'src/order-view.ts']), [2, 2, 2, 2])
})

test('images, fonts and other binary files are for skimming, whatever word is in their name', () => {
  const order = ruleOrder([
    { path: 'src/assets/card-type-preview.png' }, { path: 'src/api/Logo.SVG' }, { path: 'assets/fonts/plain.woff2' }, { path: 'data/schema.bin', note: 'binary' }, { path: 'src/card-type.ts' }
  ], 'en')
  assert.deepEqual(order.steps.map(({ id, paths }) => [id, ...paths]), [
    [0, 'src/card-type.ts'], [4, 'src/assets/card-type-preview.png', 'src/api/Logo.SVG', 'assets/fonts/plain.woff2', 'data/schema.bin']
  ])
})

test('mocks and stories are for skimming, a test of them or a product’s own mock or story is not', () => {
  const order = ruleOrder([
    { path: 'src/views/Quote.stories.tsx' }, { path: 'src/quote.story.mdx' }, { path: 'src/__mocks__/fs.ts' }, { path: 'test/mocks/handlers.ts' }, { path: 'src/user.mock.ts' }, { path: 'store/mock_store.go' }, { path: 'store/store_mock.go' },
    { path: 'src/stories/feed.ts' }, { path: 'src/user-story.ts' }, { path: 'app/models/mock_exam.rb' }, { path: 'src/mock/exam.ts' }, { path: 'src/start-mock.ts' },
    { path: 'src/user.mock.test.ts' }, { path: 'tests/test_mock.py' }, { path: 'store/mock_store_test.go' }, { path: 'src/mocks/handlers.test.ts' }, { path: 'src/mocks/test_handlers.py' }
  ], 'en')
  assert.deepEqual(order.steps.map(({ id, paths }) => [id, ...paths]), [
    [1, 'src/stories/feed.ts', 'src/user-story.ts', 'app/models/mock_exam.rb', 'src/mock/exam.ts', 'src/start-mock.ts'],
    [3, 'src/user.mock.test.ts', 'tests/test_mock.py', 'store/mock_store_test.go', 'src/mocks/handlers.test.ts', 'src/mocks/test_handlers.py'],
    [4, 'src/views/Quote.stories.tsx', 'src/quote.story.mdx', 'src/__mocks__/fs.ts', 'test/mocks/handlers.ts', 'src/user.mock.ts', 'store/mock_store.go', 'store/store_mock.go']
  ])
})

test('the next unseen file is one to read first, else the next one down, then from the top', () => {
  const next = (unseen: string[], after?: string) => nextUnseen(['first', 'second', 'a', 'b', 'c'], ['first', 'second'], unseen, after)
  assert.equal(next(['second', 'a', 'c'], 'b'), 'second')
  assert.equal(next(['second'], 'b'), 'second', 'all others are seen')
  assert.deepEqual([next(['a', 'c'], 'b'), next(['a'], 'b'), next(['a', 'c'])], ['c', 'a', 'a'], 'those to read first are seen')
  assert.equal(next([]), undefined)
})

test('a file with a finding is never for skimming, also when the finding comes later', () => {
  const skims = [{ path: 'src/card-type.svg' }, { path: 'yarn.lock' }, { path: 'src/generated/api.ts' }, { path: 'src/logo.png' }]
  const keep = new Set(['src/card-type.svg', 'yarn.lock', 'src/generated/api.ts'])
  const expected = [[0, 'src/generated/api.ts'], [1, 'yarn.lock'], [2, 'src/card-type.svg'], [4, 'src/logo.png']]
  const steps = (order: ReviewOrder) => order.steps.map(({ id, paths }) => [id, ...paths])
  assert.deepEqual(steps(ruleOrder(skims, 'en', keep)), expected)
  const late = guideOrder(ruleOrder(skims, 'en'), skims, 'en', { rules: [], keep, pinned: new Set(), only: keep })
  assert.deepEqual([steps(late), late.unrefined], [expected, true], 'and a model may still refine it')
})

// ---- REVIEW.md ----
const none: ReadonlySet<string> = new Set()
const domain = 'apps/core-api/src/domain/order.ts'
const service = 'apps/core-api/src/services/order.ts'
const post = 'apps/core-api/src/routes/orders/post.ts'
const patch = 'apps/core-api/src/routes/orders/_id/patch.ts'
const change: ReviewFile[] = [post, 'yarn.lock', service, patch, domain].map((path) => ({ path }))
const rules = reviewRules({ rules: [
  { pattern: 'apps/*/src/domain/**', target: 'first', reason: 'Business rules live here' },
  { pattern: '**/routes/**', target: 'skim', reason: 'REVIEW.md: Validated by the framework' }
] })!
const guide = (order: ReviewOrder, o: Partial<Parameters<typeof guideOrder>[3]> = {}) => guideOrder(order, change, 'en', { rules, keep: none, pinned: none, ...o })
const shown = (order: ReviewOrder) => order.steps.map(({ id, paths }) => [id, ...paths])

test('REVIEW.md rules put files first or in skim, and a reason stands only over its own files', () => {
  const order = guide(ruleOrder(change, 'ko'))
  assert.deepEqual(shown(order), [[-1, domain], [1, service], [4, post, patch, 'yarn.lock']])
  assert.equal(guideOrder(ruleOrder(change, 'ko'), change, 'ko', { rules, keep: none, pinned: none }).steps[0]!.name, '먼저 볼 것')
  assert.deepEqual(byReason(order, order.steps[2]!.paths, (path) => path), [
    { reason: 'REVIEW.md: Validated by the framework', items: [post, patch] }, { reason: undefined, items: ['yarn.lock'] }
  ])
  assert.deepEqual(shown(guideOrder(ruleOrder(change, 'en'), change, 'en', { rules: [], keep: none, pinned: none })), [[1, service, domain], [2, post, patch], [4, 'yarn.lock']])
})

test('a file named like a built-in property gets no made-up reason', () => {
  assert.equal(guidedReason(ruleOrder([{ path: 'constructor' }], 'en'), ['constructor']), undefined)
})

test('a folder bundle never mixes files a rule is about with others', () => {
  const many = [...Array.from({ length: 5 }, (_, i) => ({ path: `src/routes/r${i}.ts` })), { path: 'src/routes/pnpm.lock' }, { path: 'a.lock' }]
  const order = guideOrder(ruleOrder(many, 'en'), many, 'en', { rules: reviewRules({ rules: [{ pattern: 'src/routes/*.ts', target: 'skim', reason: 'r' }] })!, keep: none, pinned: none })
  assert.deepEqual(bundlesOf(order.steps[0]!, order).map(({ name, paths }) => [name, paths.length]), [['src/routes/', 5], ['src/routes/', 1], ['./', 1]])
})

test('paths and globs as people write them match; unusable patterns and answers are dropped', () => {
  const match = (pattern: string) => {
    const paths = ['src/routes/a.ts', 'src/a.ts', 'app/[id]/page.md', 'yarn.lock', 'pkg/yarn.lock', 'src/routes.old/a.ts'].map((path) => ({ path }))
    return Object.keys(guideOrder(ruleOrder(paths, 'en'), paths, 'en', { rules: reviewRules({ rules: [{ pattern, target: 'first', reason: '' }] })!, keep: none, pinned: none }).guided).sort()
  }
  assert.deepEqual(match('src/routes'), ['src/routes/a.ts'])
  assert.deepEqual(match('routes/'), ['src/routes/a.ts'])
  assert.deepEqual(match('./src/*'), ['src/a.ts'])
  assert.deepEqual(match('/yarn.lock'), ['yarn.lock'])
  assert.deepEqual(match('yarn.lock'), ['pkg/yarn.lock', 'yarn.lock'])
  assert.deepEqual(match('app/[id]/page.md'), ['app/[id]/page.md'])
  assert.deepEqual(match('src/**/?.{ts,tsx}'), ['src/a.ts', 'src/routes.old/a.ts', 'src/routes/a.ts'])
  for (const pattern of ['', '**', '**/*', '!src/a.ts', '../src/a.ts', 'src\\a.ts', 'src//a.ts', 'src/\u0000a.ts', `src/${'a'.repeat(200)}`, '{a,b}{a,b}{a,b}{a,b}', `a${`{${','.repeat(62)}}`.repeat(3)}`])
    assert.deepEqual(reviewRules({ rules: [{ pattern, target: 'skim', reason: 'x' }] }), [], pattern)
  assert.deepEqual(reviewRules({ rules: [null, 'src', { pattern: 1, target: 'skim' }, { pattern: 'src/a.ts', target: 'hide', reason: 'x' }] }), [])
  assert.equal(reviewRules({ steps: [] }), undefined)
  assert.equal(reviewRules({ rules: Array.from({ length: 900 }, (_, i) => ({ pattern: `src/${i}`, target: 'skim', reason: 'x' })) })!.length, 40)
  // Without a reason the pattern stands in; control characters and length are cut.
  assert.deepEqual(reviewRules({ rules: [{ pattern: 'src/a.ts', target: 'core', reason: '' }] }), [{ pattern: 'src/a.ts/**', target: 'core', reason: 'src/a.ts' }])
  assert.equal(reviewRules({ rules: [{ pattern: 'a.ts', target: 'core', reason: `a\u202e\n b${'x'.repeat(900)}` }] })![0]!.reason.slice(0, 4), 'a bx')
})

test('late rules leave the seen rows in place, and still put the files to read first at the front', () => {
  const base = ruleOrder(change, 'en')
  assert.deepEqual(shown(base), [[1, service, domain], [2, post, patch], [4, 'yarn.lock']])
  assert.deepEqual(shown(guide(base, { pinned: new Set([service]) })), [[-1, domain], [1, service], [4, post, patch, 'yarn.lock']])
  assert.deepEqual(shown(guide(base, { pinned: new Set([post]) })), [[-1, domain], [1, service], [2, post], [4, patch, 'yarn.lock']])
  // The first row is the one being read as long as nothing is chosen. A file to read first that was seen stays.
  const open = ruleOrder([{ path: 'src/types.ts' }, ...change], 'en')
  const late = (pinned: string[]) => shown(guideOrder(open, [{ path: 'src/types.ts' }, ...change], 'en', { rules, keep: none, pinned: new Set(pinned) }))
  assert.deepEqual(late(['src/types.ts']), [[-1, domain], [0, 'src/types.ts'], [1, service], [4, post, patch, 'yarn.lock']])
  assert.deepEqual(late([domain]), [[0, 'src/types.ts'], [1, service, domain], [4, post, patch, 'yarn.lock']])
})

test('a rule never puts a file with a finding in skim, also when the finding comes later', () => {
  assert.deepEqual(shown(guide(ruleOrder(change, 'en'), { keep: new Set([patch]) })), [[-1, domain], [1, service], [2, patch], [4, post, 'yarn.lock']])
  const later = guide(guide(ruleOrder(change, 'en')), { keep: new Set([patch]), only: new Set([patch]) })
  assert.deepEqual(shown(later), [[-1, domain], [1, service], [2, patch], [4, post, 'yarn.lock']])
  assert.equal(later.guided[patch], undefined)
})

test('the refinement keeps the rules and only moves a file up out of their skim', async () => {
  const base = guide(ruleOrder(change, 'en'))
  const raise = (only: ReadonlySet<string>, pinned: ReadonlySet<string>) => guide(base, { keep: only, only, pinned })
  const answer = (steps: unknown) => requestOrder(base, async () => ({ steps, relations: [] }), () => none, raise)
  // `patch` is raised. `post`, only repeated in skim and first, is not. The domain file stays first, the lockfile in skim, and nothing goes down.
  assert.deepEqual(shown(await answer([{ id: 1, paths: [domain, patch, 'yarn.lock'], bundles: [] }, { id: 4, paths: [service, post] }, { id: -1, name: 'x', paths: [service, post] }])),
    [[-1, domain], [1, service, patch], [4, post, 'yarn.lock']])
  assert.deepEqual(shown(await requestOrder(base, async () => ({ steps: [{ id: 1, paths: [patch] }] }), () => new Set([patch]), raise)), shown(base), 'a row being read stays')
})

test('an order kept from an earlier visit comes back as it was, without what no rule could have done', () => {
  const base = ruleOrder(change, 'en')
  const saved = { ...guide(base, { pinned: new Set([post]) }), review: 'h', unrefined: true as const }
  const back = restoreReviewOrder(base, JSON.parse(JSON.stringify(saved)), 'en')!
  assert.deepEqual([shown(back), back.review, back.unrefined], [[[-1, domain], [1, service], [2, post], [4, patch, 'yarn.lock']], 'h', true])
  assert.deepEqual(shown(restoreReviewOrder(base, { steps: [{ id: -1, paths: [service] }, { id: 4, paths: [domain] }, { id: 2, paths: ['yarn.lock', 'gone.ts', post, post] }] }, 'en')!), shown(base))
})

test('the file tree keeps root files and repeated folder runs in review order', () => {
  const paths = ['root.ts', 'src/api/types/b.ts', 'src/api/types/a.ts', 'lib/c.ts', 'src/api/d.ts']
  assert.deepEqual(fileTreeOf(paths), [
    'root.ts',
    { name: 'src/api/types', folder: 'src/api/types/', paths: ['src/api/types/b.ts', 'src/api/types/a.ts'], children: ['src/api/types/b.ts', 'src/api/types/a.ts'] },
    { name: 'lib', folder: 'lib/', paths: ['lib/c.ts'], children: ['lib/c.ts'] },
    { name: 'src/api', folder: 'src/api/', paths: ['src/api/d.ts'], children: ['src/api/d.ts'] }
  ])
})

test('feature bundles keep their names in the tree and stay in reading order', () => {
  const paths = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts', 'g.ts'].map((path) => `src/${path}`)
  const order = ruleOrder(paths.map((path) => ({ path })), 'en')
  order.features = { 'src/a.ts': 'Checkout', 'src/b.ts': 'Pricing', 'src/c.ts': 'Checkout', 'src/d.ts': 'Checkout' }
  assert.deepEqual(bundlesOf(order.steps[0]!, order, true), [
    { name: 'Checkout', paths: ['src/a.ts'] },
    { name: 'Pricing', paths: ['src/b.ts'] },
    { name: 'Checkout', paths: ['src/c.ts', 'src/d.ts'] },
    { name: 'src/', paths: ['src/e.ts', 'src/f.ts', 'src/g.ts'] }
  ])
})
