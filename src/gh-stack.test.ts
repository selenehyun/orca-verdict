import { assert, test } from 'orca/testing'
import { GitHub, mergeStack, readStack, type Exec } from './github'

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
