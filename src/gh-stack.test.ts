import { assert, test } from 'orca/testing'
import { GitHub, mergeStack, mutate, readStack, readStackOffer, type Exec } from './github'

const ref = { owner: 'sample', repo: 'cart', number: 72 }
const head = 'a'.repeat(40)
const uuid = '630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42'
const http = (status: number, body: unknown): Awaited<ReturnType<Exec>> => ({
  code: status >= 400 ? 1 : 0, stdout: `HTTP/2 ${status} Test\nX: 1\n\n${JSON.stringify(body)}`, stderr: ''
})
const pr = (number: number, extra: object = {}) => ({
  number, title: `Cart ${number}`, headRefName: `cart/${number}`, headRefOid: head, state: 'OPEN', isDraft: false,
  reviewDecision: 'APPROVED', isInMergeQueue: false, mergeable: 'MERGEABLE', ...extra,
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
  for (const answer of [http(404, {}), http(200, { errors: [{ message: "Field 'stack' doesn't exist on type 'PullRequest'" }] })]) {
    assert.equal(await readStack(new GitHub(async () => answer), ref, 'me'), undefined)
  }
})

test('a lower approval or check required by the stack base blocks the entire requested range', async () => {
  const approval = stack(pr(71, { reviewDecision: 'REVIEW_REQUIRED' }))
  assert.deepEqual((await readStack(new GitHub(async () => graph(approval)), ref, 'me'))?.block, { pr: 71, reason: 'approvals' })
  const required = stack()
  required.bottom.nodes[0]!.pullRequest.baseRef.rules = {
    totalCount: 1,
    nodes: [{ type: 'REQUIRED_STATUS_CHECKS', parameters: { requiredStatusChecks: [{ context: 'test' }] } }] as never[],
  }
  assert.deepEqual((await readStack(new GitHub(async () => graph(required)), ref, 'me'))?.block, { pr: 71, reason: 'checks' })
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

test('stack merges send the reviewed head once and poll accepted and already-pending requests', async () => {
  const shown = (await readStack(new GitHub(async () => graph(stack())), ref, 'me'))!
  for (const status of ['merged', 'enqueued', 'failed', 'unknown'] as const) {
    let sent = false
    let polls = 0
    const result = await mergeStack(new GitHub(async (args, body, write) => {
      if (args.at(-1) === 'graphql') return graph(stack(pr(71, { state: sent ? 'MERGED' : 'OPEN' })))
      if (write) {
        assert.equal(sent, false)
        sent = true
        assert.deepEqual(JSON.parse(body!), { sha: head, bypass_rules: false, merge_method: 'squash' })
        return status === 'unknown' ? { code: -1, stdout: '', stderr: 'connection lost' } :
          http(status === 'enqueued' ? 409 : 202, { status: 'pending', details: { uuid } })
      }
      assert.ok(args.at(-1)?.endsWith(uuid))
      if (++polls === 1) return http(200, { status: 'pending' })
      return http(200, { status, details: { message: 'GitHub refused the merge' } })
    }, async () => {}), ref, 'me', head, shown)
    assert.deepEqual(result, status === 'merged' ? { status, merged: [71] } :
      status === 'failed' ? { status, message: 'GitHub refused the merge' } : { status })
    assert.equal(polls, status === 'unknown' ? 0 : 2)
  }
})

const part = (number: number, baseRefName: string, extra: object = {}) => ({
  ...pr(number), baseRefName, isCrossRepository: false, stack: null, stackEntry: null, ...extra
})
const candidates = (nodes: ReturnType<typeof part>[], viewerPermission = 'WRITE') => http(200, { data: {
  viewer: { login: 'me' },
  repository: { viewerPermission, isArchived: false, defaultBranchRef: { name: 'main' }, pullRequests: { nodes, pageInfo: { hasNextPage: false } } }
} })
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
        return http(201, {})
      }
      if (args.at(-1) !== 'graphql') return http(200, [])
      const { query } = JSON.parse(body!)
      if (query.includes('pullRequests(states: OPEN')) return candidates(changed ? [...chain, part(74, 'cart/73')] : chain)
      if (query.includes('bottom: entries') && posted) return graph(stack())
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
  for (const already of [false, true]) {
    let sent = false
    const fake = new GitHub(async (args, body, write) => {
      if (write) {
        assert.equal(already, false)
        assert.equal(args.at(-1), 'repos/sample/cart/stacks/70/add')
        assert.deepEqual(JSON.parse(body!), { pull_requests: [72] })
        sent = true
        return http(200, {})
      }
      if (args.at(-1) !== 'graphql') return http(200, [])
      const { query, variables } = JSON.parse(body!)
      if (query.includes('pullRequests(states: OPEN')) return candidates(nodes)
      if (query.includes('bottom: entries')) {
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
