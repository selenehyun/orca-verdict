import { assert, test } from 'orca/testing'
import { GitHub, mergeStack, pollStackMerge, readStack, type Exec } from './github'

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
