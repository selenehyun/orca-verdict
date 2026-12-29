import { assert, test } from 'orca/testing'
import { GitHub, mergeStack, mutate, pollStackMerge, readStack, readStackOffer, type Exec } from './github'

const ref = { owner: 'sample', repo: 'cart', number: 72 }
const head = 'a'.repeat(40)
const uuid = '630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42'
const http = (status: number, body: unknown): Awaited<ReturnType<Exec>> => ({
  code: status >= 400 ? 1 : 0, stdout: `HTTP/2 ${status} Test\nX: 1\n\n${JSON.stringify(body)}`, stderr: ''
})
const pr = (number: number, extra: object = {}) => ({
  number, title: `Cart ${number}`, headRefName: `cart/${number}`, baseRefName: number === 71 ? 'main' : 'cart/71', headRefOid: head, state: 'OPEN', isDraft: false,
  reviewDecision: 'APPROVED', isInMergeQueue: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isMergeQueueEnabled: false, ...extra,
})
const stack = (lower = pr(71)) => ({
  number: 70, size: 2, baseRefName: 'main',
  bottom: { nodes: [{ pullRequest: { baseRef: { rules: { totalCount: 0, nodes: [] } } } }] },
  entries: { nodes: [{ position: 1, pullRequest: lower }, { position: 2, pullRequest: pr(72) }] },
})
const graph = (value: ReturnType<typeof stack>) => http(200, { data: {
  viewer: { login: 'me' },
  repository: { viewerPermission: 'WRITE', squashMergeAllowed: true, pullRequest: { baseRefName: 'cart/71', stack: value } }
} })

test('an older host without stack support does not fail the review', async () => {
  assert.equal(await readStack(new GitHub(async () => http(200, { errors: [{ message: "Field 'stack' doesn't exist on type 'PullRequest'" }] })), ref, 'me'), undefined)
  for (const answer of [http(404, {}), http(200, { data: { viewer: { login: 'me' }, repository: { pullRequest: {} } } })]) {
    await assert.rejects(readStack(new GitHub(async () => answer), ref, 'me'))
  }
})

test('a blocked lower layer reports its own required check, ignoring an optional check of the same name', async () => {
  const reply = graph(stack(pr(71, { mergeStateStatus: 'BLOCKED' })))
  const checks = http(200, { data: { viewer: { login: 'me' }, repository: { p71: { statusCheckRollup: { contexts: { nodes: [
    { name: 'test', isRequired: true, status: 'COMPLETED', conclusion: 'FAILURE' },
    { name: 'test', isRequired: false, status: 'COMPLETED', conclusion: 'SUCCESS' },
  ] } } } } } })
  const gh = new GitHub(async (_, body) => body?.includes('p71:') ? checks : reply)
  assert.deepEqual((await readStack(gh, ref, 'me'))?.block, { pr: 71, reason: 'checks' })
})

test('a changed scope, lower head, or blocker never reaches the merge endpoint', async () => {
  const shown = (await readStack(new GitHub(async () => graph(stack())), ref, 'me'))!
  const one = stack()
  one.entries.nodes = [{ position: 1, pullRequest: pr(72) }]
  one.size = 1
  for (const changed of [one, stack(pr(71, { headRefOid: 'b'.repeat(40) })), stack(pr(71, { isDraft: true }))]) {
    const result = await mergeStack(new GitHub(async (args) => {
      assert.equal(args.at(-1), 'graphql')
      return graph(changed)
    }), ref, 'me', head, shown)
    assert.ok('changed' in result)
  }
  await assert.rejects(mergeStack(new GitHub(async () => graph(stack())), ref, 'me', 'b'.repeat(40), shown), /gh.err.mergeChanged/)
})

test('202 and 409 retain the UUID for GET, including after a lost read', async () => {
  const shown = (await readStack(new GitHub(async () => graph(stack())), ref, 'me'))!
  for (const status of [202, 409]) {
    const gh = new GitHub(async (args, body, write) => {
      if (args.at(-1) === 'graphql') return graph(stack())
      if (!write) return http(404, {})
      assert.deepEqual(JSON.parse(body!), { sha: head, merge_action: 'direct_merge', merge_method: 'squash' })
      return http(status, { status: 'pending', details: { uuid } })
    })
    assert.deepEqual(await mergeStack(gh, ref, 'me', head, shown), { status: 'pending', uuid, ...(status === 409 ? { existing: true } : {}) })
    assert.deepEqual(await pollStackMerge(gh, ref, uuid), { status: 'unknown' })
  }
  for (const status of ['merged', 'enqueued', 'failed'] as const) {
    const gh = new GitHub(async (args) => {
      assert.ok(args.at(-1)?.endsWith(uuid))
      return http(200, { status, details: {} })
    })
    assert.deepEqual(await pollStackMerge(gh, ref, uuid), { status })
  }
  const missing = new GitHub(async (args) => args.at(-1) === 'graphql' ? graph(stack()) : { code: 1, stdout: '', stderr: 'lost' })
  assert.deepEqual(await mergeStack(missing, ref, 'me', head, shown), { status: 'unknown' })
})

const part = (number: number, baseRefName: string, extra: object = {}) => ({
  ...pr(number), baseRefName, isCrossRepository: false, stack: null, stackEntry: null, ...extra
})
const candidates = (nodes: ReturnType<typeof part>[], viewerPermission = 'WRITE') => http(200, { data: {
  viewer: { login: 'me' },
  repository: { viewerPermission, isArchived: false, defaultBranchRef: { name: 'main' }, pullRequests: { nodes, pageInfo: { hasNextPage: false } } }
} })
const stackResource = (numbers: number[]) => ({
  id: 123, number: 70, node_id: 'STACK_70', url: 'https://api.github.com/repos/sample/cart/stacks/70',
  base: { ref: 'main' }, open: true, created_at: '2026-12-28T02:00:00Z',
  pull_requests: numbers.map((number) => ({ number, state: 'open', draft: false, merged_at: null, head: { ref: `cart/${number}`, sha: head } }))
})
const chain = [part(71, 'main'), part(72, 'cart/71'), part(73, 'cart/72')]

test('a stack offer needs write access and a unique, same-repository chain', async () => {
  const fetch = (nodes: ReturnType<typeof part>[], capability = 200, permission = 'WRITE') =>
    readStackOffer(new GitHub(async (args) => args.at(-1) === 'graphql' ? candidates(nodes, permission) : http(capability, [])), ref, 'me')
  assert.deepEqual((await fetch(chain))?.entries.map((entry) => entry.number), [71, 72, 73])
  assert.equal(await fetch([...chain, part(74, 'cart/72')]), undefined)
  assert.equal(await fetch([chain[0]!, part(72, 'cart/71', { isCrossRepository: true })]), undefined)
  assert.equal(await fetch(chain, 404), undefined)
  assert.equal(await fetch(chain, 200, 'READ'), undefined)
})

test('creating a stack sends only the chosen prefix after a fresh read', async () => {
  const meta = { ...pr(72), id: 'PR_72', url: 'https://github.com/sample/cart/pull/72', author: null,
    baseRefName: 'cart/71', baseRefOid: 'b'.repeat(40), reviews: { nodes: [] } }
  const context = { expectedHead: head, viewer: 'me', diff: { head, baseSha: meta.baseRefOid, baseRef: meta.baseRefName }, pending: null }
  for (const changed of [false, true]) {
    let posted = false
    const fake = new GitHub(async (args, body, write) => {
      if (write) {
        assert.equal(changed, false)
        assert.deepEqual(JSON.parse(body!), { pull_requests: [71, 72] })
        posted = true
        return http(201, stackResource([71, 72]))
      }
      if (args.at(-1) !== 'graphql') return http(200, [])
      const { query } = JSON.parse(body!)
      if (query.includes('pullRequests(states: OPEN')) return candidates(changed ? [...chain, part(74, 'cart/73')] : chain)
      if (query.includes('entries(first: 100)') && posted) return graph(stack())
      return http(200, { data: { viewer: { login: 'me' }, repository: { pullRequest: { ...meta, stack: null } } } })
    })
    const offer = await readStackOffer(new GitHub(async (args) => args.at(-1) === 'graphql' ? candidates(chain) : http(200, [])), ref, 'me')
    assert.ok(offer)
    const result = await mutate(fake, ref, context, { op: 'createStack', offer: offer!, through: 72 })
    assert.equal(posted, !changed)
    assert.deepEqual(changed ? result.stackOffer?.entries.map((entry) => entry.number) : result.stackChanged?.entries.map((entry) => entry.number),
      changed ? [71, 72, 73, 74] : [71, 72])
  }
})

test('adding above an existing stack sends only the added PR, and a preexisting membership sends nothing', async () => {
  const lower = part(71, 'main', { stack: { number: 70, size: 1 }, stackEntry: { position: 1 } })
  const nodes = [lower, part(72, 'cart/71')]
  const previous = stack()
  previous.entries.nodes.pop()
  previous.size = 1
  const meta = { ...pr(72), id: 'PR_72', url: 'https://github.com/sample/cart/pull/72', author: null,
    baseRefName: 'cart/71', baseRefOid: 'b'.repeat(40), reviews: { nodes: [] } }
  const context = { expectedHead: head, viewer: 'me', diff: { head, baseSha: meta.baseRefOid, baseRef: meta.baseRefName }, pending: null }
  for (const phase of ['new', 'existing', 'collision', 'lost'] as const) {
    const already = phase === 'existing'
    let sent = false
    const fake = new GitHub(async (args, body, write) => {
      if (write) {
        assert.equal(already, false)
        assert.equal(args.at(-1), 'repos/sample/cart/stacks/70/add')
        assert.deepEqual(JSON.parse(body!), { pull_requests: [72] })
        sent = true
        if (phase === 'collision') return http(422, { message: 'Already in a stack' })
        if (phase === 'lost') return { code: 1, stdout: '', stderr: 'connection lost' }
        return http(200, stackResource([71, 72]))
      }
      if (args.at(-1) !== 'graphql') return http(200, [])
      const { query, variables } = JSON.parse(body!)
      if (query.includes('pullRequests(states: OPEN')) return candidates(nodes)
      if (query.includes('entries(first: 100)')) {
        if (variables.number === 71) return graph(previous)
        if (sent || already) return graph(stack())
      }
      return http(200, { data: { viewer: { login: 'me' }, repository: { pullRequest: { ...meta, stack: null } } } })
    })
    const offer = await readStackOffer(fake, ref, 'me')
    assert.deepEqual(offer?.existing, { number: 70, count: 1 })
    const result = await mutate(fake, ref, context, { op: 'createStack', offer: offer!, through: 72 })
    assert.equal(sent, !already)
    assert.equal(result.stackChanged?.number, 70)
  }
})
