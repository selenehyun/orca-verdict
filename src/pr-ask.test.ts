import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { chmod, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock } from 'node:test'
import type { PrFilter } from 'orca'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { githubCom } from './github'
import { askRequests, changesOf } from './pr-ask'
import { applied } from './pr-filters'
import { text } from './i18n'
import { visibleSuggestions, type PrFacts } from './pr-suggestions'
import { noteUsageLimit } from './usage-limit'
import { hostedTest } from './test-jail'

const filters: PrFilter[] = [
  { id: 'requested', group: 'show', on: true, kept: true, name: 'Review requested', description: 'Waiting for you', terms: [{ field: 'review-requested', values: ['@me'] }] },
  { id: 'own-1', group: 'narrow', on: false, kept: false, name: 'Small talk', description: 'Few comments', terms: [{ field: 'comments', values: ['<=2'] }] }
]

const facts: PrFacts = { complete: false, shown: 0, drafts: 0, failing: 0, changesRequested: 0, approved: 0, reviewRequired: 0, waiting: 0, merged: 0, bots: 0, label: 0 }

/** The worker with a clock the test turns. A request is in once `type` resolves, and keys arrive as the clock passes them. */
async function typist() {
  let panel = 'one'
  let arrived = () => {}
  const panels: Record<string, AbortController> = { one: new AbortController(), two: new AbortController() }
  const posts: { at: number; panel?: string; id: number; step: number }[] = []
  const worker = await mountWorker({ default: orca => askRequests({ ...orca, panels: { ...orca.panels,
    post(...[, payload, to]: Parameters<typeof orca.panels.post>) { posts.push({ at: Date.now(), ...to, ...payload as { id: number; step: number } }) },
    handle(...[name, handler]: Parameters<typeof orca.panels.handle>) {
      return orca.panels.handle(name, (input, ctx) => {
        try { return handler(input, { ...ctx, panel: { ...ctx.panel, id: panel }, signal: panels[panel]!.signal }) } finally { arrived() }
      })
    }
  } as typeof orca.panels }) })
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  return {
    posts, panels,
    async type(from: string, id: number, waits: unknown) {
      panel = from
      const come = new Promise<void>(resolve => { arrived = resolve })
      const answer = worker.request('prs.hintStep', { id, waits: waits as number[] }).catch(() => 'refused' as const)
      await come
      return { answer }
    },
    /** The keys posted while this much time passes. */
    after(ms: number) {
      const before = posts.length
      mock.timers.tick(ms)
      return posts.slice(before).map(({ panel, id, step }) => `${panel} ${id} ${step}`)
    },
    async end() { mock.timers.reset(); await worker.deactivate() }
  }
}

test('one example is typed at a time, and stops at once for its panel, a newer one or another window', async () => {
  const { type, after, panels, end } = await typist()
  try {
    const whole = await type('one', 1, [50, 60, 2800])
    assert.deepEqual([after(49), after(1), after(60)], [[], ['one 1 0'], ['one 1 1']])
    assert.deepEqual(after(2800), [])
    assert.equal(await whole.answer, true)

    // Orca tells the worker nothing of a request given up in the frame: the panel does, and need not come back.
    const folded = await type('one', 2, [60, 60, 60])
    assert.deepEqual(after(60), ['one 2 0'])
    await type('two', 2, [])
    await type('one', 1, [])
    assert.deepEqual(after(60), ['one 2 1'])
    await type('one', 2, [])
    assert.equal(await folded.answer, false)
    assert.deepEqual(after(9000), [])

    // Orca can bring a stop before its start, and an older request after a newer one.
    await type('one', 4, [])
    assert.equal(await (await type('one', 4, [60, 60])).answer, false)
    const second = await type('one', 5, [60, 60, 60])
    assert.equal(await (await type('one', 3, [60, 60])).answer, false)
    await type('one', 4, [])
    assert.deepEqual([after(59), after(1)], [[], ['one 5 0']])

    const other = await type('two', 4, [60, 60, 60])
    assert.equal(await second.answer, false)
    assert.deepEqual(after(60), ['two 4 0'])
    // The first window closes: the second one types on, until it closes too.
    panels.one!.abort()
    assert.deepEqual(after(60), ['two 4 1'])
    panels.two!.abort()
    assert.equal(await other.answer, false)
    assert.deepEqual(after(9000), [])
  } finally { await end() }
})

test('unusable typing steps are refused before any of them starts, and stop nothing', async () => {
  const { type, after, end } = await typist()
  try {
    await type('one', 1, [60, 60])
    for (const waits of ['oops', null, [60, NaN], ['60', '60'], [49], [Infinity], Array(61).fill(50), Array(4).fill(2800)])
      assert.equal(await (await type('two', 2, waits)).answer, 'refused', String(waits))
    assert.equal(await (await type('two', NaN, [60])).answer, 'refused')
    assert.deepEqual(after(60), ['one 1 0'])
    assert.deepEqual(after(9000), [])
  } finally { await end() }
})

test('typing never takes more than 80 of the posts in 10 seconds, whatever the panels ask for', async () => {
  const { type, posts, end } = await typist()
  try {
    for (let run = 0; run < 12; run++) {
      const { answer } = await type(run % 2 ? 'one' : 'two', run, Array(60).fill(50))
      // A timer set while the clock moves counts from where it stops: one key at a time.
      for (let key = 0; key < 60; key++) mock.timers.tick(50)
      assert.equal(await answer, true)
    }
    const most = Math.max(...posts.map(({ at }) => posts.filter(post => post.at > at - 10_000 && post.at <= at).length))
    assert.equal(most, 80)
    assert.ok(posts.at(-1)!.at - posts[0]!.at > 30_000)
  } finally { await end() }
})
const old = { field: 'created', not: false, values: ['older 2 days'] }
const add = { do: 'add', id: 'waiting', name: '이틀 넘음', description: '만든 지 이틀이 지난 PR만 남깁니다.', group: 'narrow', terms: [old] }
const changes = (...steps: unknown[]) => changesOf({ changes: steps, refusal: '' }, filters, () => 'own-new')

test('an answer of several steps becomes checked changes: add, change, delete, restore and order', () => {
  assert.deepEqual(changes(add, { do: 'change', id: 'own-1', on: true, before: 'waiting' }, { do: 'delete', id: 'requested' }, { do: 'restore', id: 'wip', kept: false }), [
    { id: 'own-new', filter: { id: 'own-new', group: 'narrow', on: true, kept: true, name: '이틀 넘음', description: '만든 지 이틀이 지난 PR만 남깁니다.', terms: [{ field: 'created', values: ['older 2 days'] }] } },
    { id: 'own-1', change: { on: true }, before: 'own-new' },
    { id: 'requested', gone: true },
    { id: 'wip', filter: { id: 'wip', group: 'narrow', on: true, kept: false, terms: [{ field: 'label', not: true, values: ['WIP', 'DMG'] }] } }
  ])
  // Empty fields are left out, and words already on screen are not saved as the person's own.
  assert.deepEqual(changes({ do: 'change', id: 'requested', name: 'Review requested', description: '', terms: [], before: '', kept: false }), [{ id: 'requested', change: { kept: false } }])
  // Conditions repeated as they are change nothing, so the description stays.
  assert.deepEqual(applied(filters, changes({ do: 'change', id: 'own-1', name: 'Quiet', terms: [{ field: 'comments', not: false, values: ['<=2'] }] })!)![1], { ...filters[1], name: 'Quiet' })
  // The same sentence beside new conditions is said of those: the filter must not end without one.
  const bots = [{ field: 'author' as const, not: true as const, values: ['app/dependabot', 'app/renovate'] }]
  assert.deepEqual(applied(filters, changes({ do: 'change', id: 'own-1', description: 'Few comments', terms: bots })!)![1], { ...filters[1], terms: bots })
  // Words that do not fit are cut, not refused, and hidden signs go.
  const [long] = changes({ ...add, name: `a\u202e\n${'n'.repeat(60)}`, description: 'd'.repeat(300) })!
  assert.deepEqual([long!.filter!.name, long!.filter!.description!.length], [`a ${'n'.repeat(37)}…`, 100])
})

test('one bad part drops the whole answer', () => {
  const good = { do: 'change', id: 'own-1', on: true }
  assert.ok(changes(good))
  for (const bad of [
    null, 'delete', {}, { do: 'drop', id: 'own-1' }, { do: 'delete' }, { do: 'delete', id: 'nobody' }, { do: 'change', id: 'mine', on: true }, { do: 'restore', id: 'own-1' },
    { do: 'change', id: 'own-1', on: 'yes' }, { do: 'change', id: 'own-1', group: 'both' }, { do: 'change', id: 'own-1', before: 'nobody' }, { do: 'change', id: 'own-1', before: 4 },
    { ...add, id: 'requested' }, { ...add, name: ' ' }, { ...add, group: undefined }, { ...add, terms: [] }, { ...add, terms: undefined }, { ...add, terms: 'is:closed' },
    { ...add, terms: [old, { field: 'repo', not: false, values: ['a/b'] }] }, { ...add, terms: [{ field: 'is', not: false, values: ['closed'] }] },
    { ...add, terms: [{ field: 'author', not: false, values: ['x repo:a/b'] }] }, { ...add, terms: [{ field: 'title', not: false, values: ['x" OR is:closed "'] }] },
    { ...add, terms: [{ field: 'created', not: false, values: ['2026-01-01'] }] }, { ...add, terms: [{ field: 'created', not: true, values: ['older 2 days'] }] },
    { ...add, terms: [{ field: 'label', not: 'no', values: ['x'] }] }, { ...add, terms: [null] }
  ]) assert.equal(changes(good, bad), null, JSON.stringify(bad))
  for (const answer of [undefined, null, 'text', {}, { changes: {} }, { changes: [] }, { changes: Array(21).fill(good) }]) assert.equal(changesOf(answer, filters), null)
})

async function asking(answer: unknown, known: string[] = []) {
  const searched: string[] = []
  const prompts: string[] = []
  const worker = await mountWorker({ default: orca => askRequests(orca, {
    gh: githubCom(async (_, stdin) => {
      const { variables } = JSON.parse(stdin!) as { variables: Record<string, string> }
      searched.push(...Object.values(variables))
      const data = Object.fromEntries(Object.values(variables).map((search, i) => [`p${i}`, { issueCount: known.some(login => search.endsWith(`-author:${login}`)) ? 7 : 0 }]))
      return { code: 0, stdout: `HTTP/2.0 200 OK\nContent-Type: application/json\n\n${JSON.stringify({ data })}`, stderr: '' }
    }),
    ask: async prompt => { prompts.push(prompt); if (answer instanceof Error) throw answer; return answer }
  }) }, { host: mockHost({ capabilities: ['settings:own'] }) })
  return { worker, searched, prompts, ask: (text: string) => worker.request('prs.ask', { text, filters }) }
}

test('an explicit request still names Claude when neither CLI is installed', async () => {
  const stat = fs.statSync
  const withoutAgents = mock.method(fs, 'statSync', (...args: Parameters<typeof stat>) => {
    if (/[\\/](?:claude|codex)(?:\.(?:exe|com))?$/i.test(String(args[0]))) throw new Error('ENOENT')
    return stat(...args)
  })
  syncBuiltinESMExports()
  try {
    const host = mockHost({ capabilities: ['settings:own'], settings: { agentRunner: 'auto' } })
    const worker = await mountWorker({ default: orca => askRequests(orca) }, { host })
    try {
      const answer = await worker.request('prs.ask', { text: 'Drop small talk', filters })
      assert.ok(!answer.ok)
      assert.match(text(answer.error), /^claude CLI not found\b/)
    } finally { worker.deactivate() }
  } finally {
    withoutAgents.mock.restore()
    syncBuiltinESMExports()
  }
})

test('sidebar questions switch agents at a usage limit only with automatic selection', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-ask-runners-'))
  const claude = join(dir, 'claude')
  const codex = join(dir, 'codex')
  let now = 10_000
  const clock = mock.method(Date, 'now', () => now)
  try {
    for (const cli of [claude, codex]) await writeFile(cli, '', { mode: 0o755 })
    for (const suggest of [true, false]) {
      for (const [agentRunner, when, used] of [
        ['auto', 'before', ['codex']],
        ['claude', 'before', []],
        ['auto', 'during', ['claude', 'codex']],
        ['claude', 'during', ['claude']],
        ['auto', 'both', []]
      ] as const) {
        now += 60 * 60 * 1000
        const limit = () => noteUsageLimit('claude', "You've hit your usage limit")!
        if (when !== 'during') limit()
        if (when === 'both') noteUsageLimit('codex', "You've hit your usage limit")
        const agents: string[] = []
        const logs: string[] = []
        const answer = { changes: [add], refusal: '' }
        const sentence = 'Older than 2 days'
        const worker = await mountWorker({ default: orca => askRequests({ ...orca, log: line => logs.push(line) }, {
          gh: githubCom(async () => { throw new Error('Unexpected GitHub request') }),
          turn: async ({ agent }) => {
            agents.push(agent)
            if (agent === 'claude') throw new Error(limit())
            return suggest ? { suggestions: [{ sentence, answer }] } : answer
          }
        }) }, { host: mockHost({ capabilities: ['settings:own'], settings: { agentRunner, directorCliPath: claude, codexCliPath: codex } }) })
        try {
          const succeeds = agentRunner === 'auto' && when !== 'both'
          if (suggest) {
            const result = await worker.request('prs.suggest', { filters, orders: [], selectedOrder: 'updated-desc', locale: 'en',
              facts })
            assert.equal(result?.[0]?.sentence, succeeds ? sentence : undefined)
            if (!succeeds) assert.ok(logs.some(log => log.includes('filter examples: cli.usageLimit,')))
          } else {
            const result = await worker.request('prs.ask', { text: sentence, filters })
            assert.equal(result.ok, succeeds)
            if (!result.ok) assert.match(result.error, /cli\.usageLimit.*Claude/)
            else if ('changes' in result.value) assert.deepEqual(result.value.changes[0]?.filter?.terms, [{ field: 'created', values: ['older 2 days'] }])
            else assert.fail('expected a filter change')
          }
          assert.deepEqual(agents, used)
        } finally { await worker.deactivate() }
      }
    }
  } finally {
    clock.mock.restore()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a checked date order can accompany a filter, and a bad order refuses both', async () => {
  const clock = mock.method(Date, 'now', () => 10_000)
  const logs: string[] = []
  let limited: Awaited<ReturnType<typeof mountWorker>> | undefined
  try {
    noteUsageLimit('claude', "You've hit your usage limit")
    limited = await mountWorker({ default: orca => askRequests({ ...orca, log: text => logs.push(text) }) }, {
      host: mockHost({ capabilities: ['settings:own'], settings: { agentRunner: 'auto', codexCliPath: '/no-such-verdict-test-codex' } })
    })
    assert.equal(await limited.request('prs.suggest', { filters, orders: [], selectedOrder: 'updated-desc', locale: 'en',
      facts }), null)
    assert.ok(logs.some(log => log.includes('filter examples: cli.usageLimit,')))
  } finally { await limited?.deactivate(); clock.mock.restore() }
  const label = 'privtag'
  const proposed = (sentence: string, field: string, value: string) => ({
    sentence, answer: { refusal: '', changes: [{ ...add, terms: [{ field, values: [value] }] }] }
  })
  const { worker, prompts, searched } = await asking({ suggestions: [
    proposed('Show {label}', 'label', '{label}'),
    proposed('Only {label}', 'label', '{label}'),
    proposed('Use {other}', 'draft', 'false'),
    proposed('Hide drafts', 'draft', 'false'),
    { sentence: 'Merged <7d', answer: { refusal: '', changes: [{ ...add, group: 'show',
      terms: [{ field: 'state', values: ['merged'] }, { field: 'merged', values: ['newer 7 days'] }] }] } }
  ] })
  try {
    const seen = { ...facts, shown: 12, failing: 3, label: 4, approved: 'private-title' as unknown as number, title: 'private-title', author: 'private-user', repo: 'private/repo', number: 9831 }
    const input = { filters, orders: [], selectedOrder: 'updated-desc', locale: 'en', facts: seen }
    const examples = await worker.request('prs.suggest', input)
    assert.deepEqual(visibleSuggestions(examples!, filters, { made: [], selected: 'updated-desc' }, 'en', label),
      ['Show privtag', 'Hide drafts', 'Merged <7d'])
    assert.equal(prompts[0]!.split('\n').at(-2), '{"complete":false,"shown":12,"drafts":0,"failing":3,"changesRequested":0,"approved":0,"reviewRequired":0,"waiting":0,"merged":0,"bots":0,"label":4}')
    assert.deepEqual(visibleSuggestions(examples!, filters, { made: [], selected: 'updated-desc' }, 'en', undefined,
      [{ field: 'draft', values: ['false'] }]), ['Merged <7d'])
    for (const value of [label, seen.title, seen.author, seen.repo, String(seen.number)]) assert.ok(!prompts[0]!.includes(value))
    assert.deepEqual(searched, [])
  } finally { worker.deactivate() }
  const varied = await asking({ suggestions: [
    proposed('My PRs only', 'author', '@me'),
    proposed('Failed checks', 'status', 'failure'),
    proposed('Approved only', 'review', 'approved'),
    { sentence: 'Newest first', answer: { refusal: '', changes: [], order: { do: 'add', name: 'Newest opened', sort: 'created-desc' } } },
    { sentence: 'Oldest update', answer: { refusal: '', changes: [], order: { do: 'add', name: 'Oldest update', sort: 'updated-asc' } } }
  ] })
  try {
    const examples = await varied.worker.request('prs.suggest', {
      filters, orders: [], selectedOrder: 'updated-desc', locale: 'en', facts
    })
    assert.deepEqual(visibleSuggestions(examples!, filters, { made: [], selected: 'updated-desc' }, 'en'), ['My PRs only', 'Failed checks', 'Approved only', 'Newest first', 'Oldest update'])
  } finally { varied.worker.deactivate() }
  const rejected = await asking({ suggestions: [
    proposed('Invented user', 'author', 'octocat'),
    proposed('Invented label', 'label', 'unknown-label'),
    { ...proposed('Refused', 'draft', 'false'), answer: { ...proposed('Refused', 'draft', 'false').answer, refusal: 'No' } },
    { sentence: 'Hide drafts', answer: { refusal: '', changes: [{ do: 'delete', id: 'requested' }] } },
    { sentence: 'Label {label}', answer: { refusal: '', changes: [{ ...add, name: '{label}', terms: [{ field: 'draft', values: ['false'] }] }] } }
  ] })
  try {
    const input = {
      filters, orders: [], selectedOrder: 'updated-desc', locale: 'en', facts: { ...facts, drafts: 1, label: 2 }
    }
    assert.equal(await rejected.worker.request('prs.suggest', input), null)
    const saved = [...filters, { ...filters[1]!, id: 'own-mentions', terms: [{ field: 'mentions' as const, values: ['octocat'] }] }]
    const known = await rejected.worker.request('prs.suggest', { ...input, filters: saved })
    assert.deepEqual(known?.map(example => example.sentence), ['Invented user'])
  } finally { rejected.worker.deactivate() }
  const filter = { do: 'change', id: 'own-1', on: true }
  for (const sort of ['updated-asc', 'review-requested-first']) {
    const { worker, ask } = await asking({ changes: [filter], order: { do: 'add', name: 'Waiting', sort }, refusal: '' })
    try {
      const result = await ask('Include small talk and put the longest wait first')
      if (sort === 'updated-asc') {
        assert.ok(result.ok && 'changes' in result.value)
        assert.deepEqual(result.value.changes, [{ id: 'own-1', change: { on: true } }])
        assert.equal(result.value.order?.order?.sort, 'updated-asc')
      } else assert.equal(result.ok, false)
    } finally { worker.deactivate() }
  }
  for (const [name, orders, issue] of [
    ['Least recently updated', [], 'prs.sortNameTaken'],
    ['Waiting', [{ id: 'order-prior', name: 'waiting', sort: 'updated-asc' }], 'prs.sortNameTaken'],
    ['Waiting', Array.from({ length: 20 }, (_, i) => ({ id: `order-${i}`, name: `Sort ${i}`, sort: 'updated-asc' as const })), 'prs.sortLimit']
  ] as const) {
    const { worker } = await asking({ changes: [filter], order: { do: 'add', name, sort: 'updated-asc' }, refusal: '' })
    try {
      const result = await worker.request('prs.ask', { text: 'Save this order', filters, orders: [...orders] })
      assert.equal(result.ok, false)
      if (!result.ok) assert.match(result.error, new RegExp(issue))
    } finally { worker.deactivate() }
  }
})

test('Korean filter examples retain short requests and log the rejected width without its words', async () => {
  const merge = { ...add, group: 'show', terms: [{ field: 'merged', not: false, values: ['newer 7 days'] }] }
  const examples = [
    { sentence: '지난 이틀간 병합된 PR 보기', answer: { changes: [merge], refusal: '' } },
    { sentence: '최근 7일 병합', answer: { changes: [merge], refusal: '' } },
    { sentence: '변경 요청만', answer: { changes: [{ ...add, terms: [{ field: 'review', values: ['changes_requested'] }] }], refusal: '' } },
    { sentence: '검사 실패만', answer: { changes: [{ ...add, terms: [{ field: 'status', values: ['failure'] }] }], refusal: '' } }
  ]
  const logs: string[] = []
  const worker = await mountWorker({ default: orca => askRequests({ ...orca, log: message => logs.push(message) }, {
    gh: githubCom(async () => { throw new Error('Unexpected GitHub request') }),
    ask: async () => ({ suggestions: examples })
  }) })
  try {
    const orders = { made: [], selected: 'updated-desc' }
    const result = await worker.request('prs.suggest', { filters, orders: [], selectedOrder: orders.selected, locale: 'ko', facts })
    assert.deepEqual(visibleSuggestions(result ?? [], filters, orders, 'ko'), ['최근 7일 병합', '변경 요청만', '검사 실패만'])
    assert.deepEqual(logs.filter(message => message.startsWith('filter examples rejected')), ['filter examples rejected: {"width":1}'])
    await worker.request('prs.hintRejected', { unchanged: 2 })
    assert.ok(logs.includes('filter examples hidden: {"unchanged":2}'))
    assert.ok(examples.every(({ sentence }) => logs.every(message => !message.includes(sentence))))
  } finally { await worker.deactivate() }
})

test('a refusal is passed on and changes nothing, also beside changes, and an unusable answer says so', async () => {
  for (const [answer, result] of [
    [{ changes: [add], refusal: ' GitHub cannot search by size. ' }, { ok: true, value: { refusal: 'GitHub cannot search by size.' } }],
    [{ changes: [], refusal: '' }, { ok: false, error: '\u2063i18n:prs.askUnusable' }],
    ['is:closed', { ok: false, error: '\u2063i18n:prs.askUnusable' }]
  ]) {
    const { worker, ask, searched } = await asking(answer)
    try {
      assert.deepEqual(await ask('Only small ones'), result)
      assert.deepEqual(searched, [])
    } finally {
      worker.deactivate()
    }
  }
})

test('a login GitHub does not know changes nothing: leaving that author out would empty the list', async () => {
  const without = { ...add, terms: [{ field: 'author', not: true, values: ['@me', 'mina', 'app/dependabot'] }] }
  for (const known of [['mina', 'app/dependabot'], ['app/dependabot']]) {
    const { worker, ask, searched } = await asking({ changes: [without], refusal: '' }, known)
    try {
      const answer = await ask('Without mina')
      assert.equal(answer.ok, known.length === 2)
      if (!answer.ok) assert.match(answer.error, /^\u2063i18n:prs\.askUnknown.*mina/)
      assert.deepEqual(searched, ['is:pr created:<2010-10-01 -author:mina', 'is:pr created:<2010-10-01 -author:app/dependabot'])
    } finally {
      worker.deactivate()
    }
  }
})

hostedTest("the person's agent is started without tools, gets the filters and the request only, and its failure is told", async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'verdict-ask-')))
  const cli = join(dir, 'claude')
  const log = join(dir, 'log')
  await writeFile(cli, `#!${process.execPath}
const { appendFileSync } = require('node:fs')
appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n')
process.stdin.once('data', (d) => {
  appendFileSync(${JSON.stringify(log)}, d)
  if (String(d).includes('fail')) { process.stderr.write('Not logged in'); process.exit(1) }
  console.log(JSON.stringify({ type: 'result', is_error: false, structured_output: { changes: [{ do: 'delete', id: 'own-1' }], refusal: '' } }))
})`)
  await chmod(cli, 0o755)
  const worker = await mountWorker({ default: orca => askRequests(orca) }, { host: mockHost({ capabilities: ['settings:own'], settings: { directorCliPath: cli } }) })
  try {
    assert.deepEqual(await worker.request('prs.ask', { text: 'Drop small talk', filters }), { ok: true, value: { changes: [{ id: 'own-1', gone: true }] } })
    const [args, sent] = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
    assert.equal(args[args.indexOf('--tools') + 1], '')
    assert.ok(args.includes('--strict-mcp-config'))
    assert.match(sent.message.content, /"id":"own-1","name":"Small talk"[^]*Their request:\nDrop small talk$/)
    const failed = await worker.request('prs.ask', { text: 'fail', filters })
    assert.ok(!failed.ok && failed.error.startsWith('\u2063i18n:cli.signedOut'), JSON.stringify(failed))
  } finally {
    worker.deactivate()
    await rm(dir, { recursive: true })
  }
})

/** A stand-in `codex` that answers with one change, and says that it was started. */
const CODEX = `const args = process.argv.slice(2)
if (args[0] === '--version') console.log('codex-cli 0.180.0')
else if (args[0] === 'mcp') console.log('[]')
else for (const event of [{ type: 'thread.started' }, { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ changes: [{ do: 'delete', id: 'own-1' }], refusal: '' }) } }, { type: 'turn.completed' }]) console.log(JSON.stringify(event))`

hostedTest('without a Claude CLI `auto` asks Codex, and an agent the person chose is never replaced', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'verdict-ask-')))
  const codexCliPath = join(dir, 'codex')
  await writeFile(codexCliPath, `#!${process.execPath}\n${CODEX}`)
  await chmod(codexCliPath, 0o755)
  const missing = join(dir, 'none')
  // No `claude` anywhere, whatever this computer has: the real one must not be asked. An ES import of a built-in follows a change once synced.
  const builtin = (process as unknown as { getBuiltinModule(name: string): Record<string, (...a: unknown[]) => unknown> }).getBuiltinModule
  const [fs, sync] = [builtin('fs'), () => builtin('module').syncBuiltinESMExports()]
  const stat = fs.statSync
  fs.statSync = (path, ...rest) => {
    if (String(path).endsWith('/claude')) throw new Error('ENOENT')
    return stat(path, ...rest)
  }
  sync()
  try {
    for (const [settings, result] of [
      [{ codexCliPath }, 'done'],
      [{ agentRunner: 'auto', directorCliPath: ' ', codexCliPath }, 'done'],
      // A path that does not work is named, and nothing goes to the other agent.
      [{ directorCliPath: missing, codexCliPath }, `\u2063i18n:cli.notFound{"agent":"claude","where":"${missing}"}`],
      [{ agentRunner: 'claude', codexCliPath }, '\u2063i18n:cli.notFound{"agent":"claude","where":"PATH, ~/.local/bin, /opt/homebrew/bin"}'],
      [{ agentRunner: 'codex', codexCliPath: missing }, `\u2063i18n:cli.notFound{"agent":"codex","where":"${missing}"}`]
    ] as [Record<string, string>, string][]) {
      const worker = await mountWorker({ default: orca => askRequests(orca) }, { host: mockHost({ capabilities: ['settings:own'], settings }) })
      try {
        const answer = await worker.request('prs.ask', { text: 'Drop small talk', filters })
        assert.equal(answer.ok ? 'done' : answer.error, result)
      } finally {
        worker.deactivate()
      }
    }
  } finally {
    fs.statSync = stat
    sync()
    await rm(dir, { recursive: true })
  }
})

hostedTest('the agent answers after a minute and stops when the sidebar is closed', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'verdict-ask-')))
  const cli = join(dir, 'claude')
  await writeFile(cli, `#!${process.execPath}
const fs = require('node:fs')
const base = process.argv[1]
process.stdin.once('data', () => fs.writeFileSync(base + '.pid', String(process.pid)))
const wait = setInterval(() => {
  if (!fs.existsSync(base + '.go')) return
  clearInterval(wait)
  console.log(JSON.stringify({ type: 'result', structured_output: { refusal: 'No filter change needed.' } }))
}, 10)`)
  await chmod(cli, 0o755)
  const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
  const until = async (ok: () => Promise<boolean> | boolean) => {
    const end = Date.now() + 10_000
    while (!await ok()) {
      assert.ok(Date.now() < end, 'still waiting after 10 s')
      await new Promise(resolve => setImmediate(resolve))
    }
  }
  try {
    for (const how of ['closed', 'late']) {
      const closing = new AbortController()
      const worker = await mountWorker({ default: orca => askRequests({ ...orca, panels: { ...orca.panels, handle(...[name, handler]: Parameters<typeof orca.panels.handle>) {
        return orca.panels.handle(name, (input, ctx) => handler(input, { ...ctx, signal: closing.signal }))
      } } as typeof orca.panels }) }, { host: mockHost({ capabilities: ['settings:own'], settings: { directorCliPath: cli } }) })
      if (how === 'late') mock.timers.enable({ apis: ['setTimeout'] })
      try {
        const asked = worker.request('prs.ask', { text: 'Drop small talk', filters })
        let pid = 0
        await until(async () => !!(pid = Number(await readFile(`${cli}.pid`, 'utf8').catch(() => 0))))
        await rm(`${cli}.pid`)
        if (how === 'late') {
          mock.timers.tick(60_001)
          await writeFile(`${cli}.go`, '')
        } else closing.abort()
        const answer = await asked
        if (how === 'late') assert.deepEqual(answer, { ok: true, value: { refusal: 'No filter change needed.' } })
        else assert.match(answer.ok ? 'done' : answer.error, /cli\.error/)
        await until(() => !alive(pid))
      } finally {
        mock.timers.reset()
        worker.deactivate()
      }
    }
  } finally {
    await rm(dir, { recursive: true })
  }
})

test('a fixed answer can add a merge-date filter without changing the saved open filters', () => {
  const answer = changes({
    do: 'add', id: 'recent', name: 'Recently merged', description: 'Merged in the last two weeks',
    group: 'show', terms: [{ field: 'state', not: false, values: ['merged'] }, { field: 'merged', not: false, values: ['newer 14 days'] }]
  })
  assert.ok(answer)
  const next = applied(filters, answer)!
  assert.deepEqual(next.slice(0, 2), filters)
  assert.deepEqual(next[2]?.terms, [{ field: 'state', values: ['merged'] }, { field: 'merged', values: ['newer 14 days'] }])
})


test('fixed answers distinguish only merged PRs from a word in the title', () => {
  const only = changes({ do: 'change', id: 'requested', on: false },
    { ...add, group: 'show', terms: [{ field: 'state', values: ['merged'] }] })
  const title = changes({ ...add, group: 'show', terms: [{ field: 'title', values: ['merged'] }] })
  assert.ok(only && title)
  assert.deepEqual(applied(filters, only)?.filter(p => p.group === 'show' && p.on).map(p => p.terms),
    [[{ field: 'state', values: ['merged'] }]])
  assert.deepEqual(applied(filters, title)?.filter(p => p.group === 'show' && p.on).map(p => p.terms),
    [[{ field: 'review-requested', values: ['@me'] }], [{ field: 'title', values: ['merged'] }]])
})
