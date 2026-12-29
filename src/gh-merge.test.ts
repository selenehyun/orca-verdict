// Merging an approved PR: the policy read from GitHub, why it cannot be merged now, and a write that merges once or not at all.
import { assert, mountWorker, test } from 'orca/testing'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { REVIEW_EXT } from './build.mjs'
import { parseReview, serializeReview } from './format'
import { GhError, GitHub, mutate, readMerge, type Exec, type Seen } from './github'
import type { GhLoad, MergeInfo, MergeMethod } from './gh-model'
import { cliGone, usedVerdictHost as mockHost, makeRepo, tagsOf } from './test-repo'
import * as main from './worker'

const ref = { owner: 'o', repo: 'r', number: 7 }
const HEAD = 'a'.repeat(40)
const BASE = 'b'.repeat(40)
const list = (nodes: unknown[], endCursor: string | null = null) => ({ nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } })
const run = (name: string, conclusion: string | null, isRequired = false, startedAt = '2026-12-23T00:00:00Z') => ({ __typename: 'CheckRun', name, status: conclusion ? 'COMPLETED' : 'IN_PROGRESS', conclusion, startedAt, isRequired, checkSuite: { workflowRun: { event: 'pull_request', workflow: { name: 'CI' } } } })
const pulls = (allowedMergeMethods: MergeMethod[] | null, requiredReviewThreadResolution = false) => ({ type: 'PULL_REQUEST', parameters: { allowedMergeMethods, requiredReviewThreadResolution } })
const classic = (x: object = {}) => ({ requiresLinearHistory: false, requiresConversationResolution: false, requiredStatusCheckContexts: [], ...x })
type State = { viewer?: string; repo?: object; pr?: object; rules?: unknown[]; base?: object }
const approvedBy = (login: string, oid = HEAD) => ({ latestOpinionatedReviews: { nodes: [{ state: 'APPROVED', author: { login }, commit: { oid } }] } })
/** GitHub's answer to the policy read: an approved, mergeable PR of an open repository, but for what a test says. */
const policy = (s: State = {}) => ({
  viewer: { login: s.viewer ?? 'me' },
  repository: {
    viewerPermission: 'WRITE', isArchived: false, viewerDefaultMergeMethod: 'SQUASH', mergeCommitAllowed: true, squashMergeAllowed: true, rebaseMergeAllowed: true, ...s.repo,
    pullRequest: {
      state: 'OPEN', isDraft: false, reviewDecision: 'APPROVED', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', viewerCanMergeAsAdmin: false, isMergeQueueEnabled: false, isInMergeQueue: false, baseRefName: 'main', headRefOid: HEAD,
      baseRef: { refUpdateRule: null, branchProtectionRule: null, rules: { totalCount: s.rules?.length ?? 0, nodes: (s.rules ?? []).map((x) => ({ repositoryRuleset: { databaseId: 5 }, ...(x as object) })) }, ...s.base },
      ...approvedBy('you'), reviewThreads: list([]), statusCheckRollup: null, ...s.pr
    }
  }
})
const meta = (pr: object = {}, viewer = 'me') => ({ viewer: { login: viewer }, repository: { pullRequest: { id: 'PR_1', number: 7, url: 'https://github.com/o/r/pull/7', title: 't', state: 'OPEN', isDraft: false, reviewDecision: 'APPROVED', author: null, baseRefOid: BASE, baseRefName: 'main', headRefOid: HEAD, headRefName: 'f', reviews: { nodes: [] }, ...pr } } })
const ok = (data: unknown) => ({ code: 0, stdout: `HTTP/2.0 200 OK\nX: 1\n\n${JSON.stringify({ data })}`, stderr: '' })
const rest = (data: unknown) => ({ code: 0, stdout: `HTTP/2.0 200 OK\nX: 1\n\n${JSON.stringify(data)}`, stderr: '' })
/** `ruleset`: what GitHub's REST API says of ruleset 5, the only one here. */
function github(answer: (query: string, vars: Record<string, unknown>) => Awaited<ReturnType<Exec>>, ruleset = rest({ current_user_can_bypass: 'never' })) {
  const sent: { query: string; vars: Record<string, unknown> }[] = []
  const gh = new GitHub(async (args, stdin) => {
    if (args.at(-1) === 'repos/o/r/rulesets/5') return ruleset
    const { query, variables: vars } = JSON.parse(stdin!)
    sent.push({ query, vars })
    return answer(query, vars)
  }, async () => {})
  return { gh, sent, merges: () => sent.filter((x) => x.query.startsWith('mutation')) }
}
const read = (s: State = {}) => readMerge(github(() => ok(policy(s))).gh, ref, 'me')
const info = async (s: State = {}) => {
  const got = await read(s)
  assert.ok(typeof got === 'object', String(got))
  return got as MergeInfo
}

test('allowed methods are those of the repository and of every rule of the branch, in GitHub order', async () => {
  const methods = async (s: State) => (await info(s)).methods.join()
  assert.equal(await methods({}), 'MERGE,SQUASH,REBASE')
  assert.equal(await methods({ repo: { mergeCommitAllowed: false } }), 'SQUASH,REBASE')
  assert.equal(await methods({ rules: [pulls(['MERGE', 'SQUASH'])] }), 'MERGE,SQUASH')
  assert.equal(await methods({ rules: [pulls(['MERGE', 'SQUASH']), pulls(['SQUASH', 'REBASE'])] }), 'SQUASH', 'two rulesets')
  assert.equal(await methods({ repo: { rebaseMergeAllowed: false }, rules: [pulls(['MERGE', 'REBASE'])] }), 'MERGE', 'a ruleset and the repository setting')
  assert.equal(await methods({ rules: [{ type: 'REQUIRED_LINEAR_HISTORY', parameters: null }] }), 'SQUASH,REBASE')
  assert.equal(await methods({ base: { refUpdateRule: classic({ requiresLinearHistory: true }) } }), 'SQUASH,REBASE', 'classic protection, without admin rights')
  assert.equal(await methods({ base: { branchProtectionRule: classic({ requiresLinearHistory: true }) } }), 'SQUASH,REBASE', 'classic protection, as an admin')
  assert.deepEqual(await info({ repo: { squashMergeAllowed: false, rebaseMergeAllowed: false }, rules: [{ type: 'REQUIRED_LINEAR_HISTORY', parameters: null }] }).then((x) => [x.methods, x.method]), [[], undefined], 'none left')
})

test('the default is the viewer default when allowed, else the first allowed one', async () => {
  assert.equal((await info()).method, 'SQUASH')
  assert.equal((await info({ repo: { squashMergeAllowed: false } })).method, 'MERGE')
  assert.equal((await info({ repo: { squashMergeAllowed: false, mergeCommitAllowed: false } })).method, 'REBASE')
})

test('a policy that cannot be read whole offers no method', async () => {
  const unread = (s: State) => assert.rejects(read(s), (e: unknown) => e instanceof GhError && e.code === 'mergePolicy' && e.detail === 'main')
  await unread({ rules: [pulls(null)] })
  await unread({ rules: [{ type: 'PULL_REQUEST', parameters: null }] })
  await unread({ repo: { squashMergeAllowed: null } })
  await unread({ base: { rules: null } })
  await unread({ base: { rules: { totalCount: 101, nodes: [] } } })
  await unread({ pr: { baseRef: null } })
  const refused = github(() => ({ code: 1, stdout: `HTTP/2.0 200 OK\nX: 1\n\n${JSON.stringify({ data: policy(), errors: [{ type: 'FORBIDDEN', message: 'no' }] })}`, stderr: '' }))
  await assert.rejects(readMerge(refused.gh, ref, 'me'), /gh\.err\.forbidden/)
})

const admin = (mergeStateStatus: string): State => ({ repo: { viewerPermission: 'ADMIN' }, pr: { viewerCanMergeAsAdmin: true, mergeStateStatus } })
test('an administrator merges what meets the rules, and nothing else', async () => {
  const got = await info(admin('CLEAN'))
  assert.deepEqual([got.method, got.block], ['SQUASH', undefined])
  for (const [state, why] of [['BLOCKED', 'blocked'], ['BEHIND', 'behind'], ['UNKNOWN', 'checking']] as const) assert.deepEqual((await info(admin(state))).block, { why })
  assert.deepEqual(await press({ policy: admin('CLEAN') }).then((x) => [x.out, x.merges.length]), [{}, 1])
  // Blocked since the confirmation opened, or only since the worker's own check of the rules: GitHub itself would let an administrator through.
  assert.deepEqual(await press({ policy: admin('BLOCKED') }), { out: 'mergeChanged', merges: [] })
  for (const last of ['BLOCKED', 'BEHIND', 'UNKNOWN', 'DIRTY']) assert.deepEqual(await press({ policy: admin('CLEAN'), last: admin(last) }), { out: 'mergeChanged', merges: [] }, last)
})

test('a viewer who can bypass a ruleset is offered no merge here', async () => {
  const bypass = (got: Promise<unknown>) => assert.rejects(got, (e: unknown) => e instanceof GhError && e.code === 'mergeBypass' && e.detail === 'main')
  const ruled = (type: string, answer: Parameters<typeof github>[1]) => readMerge(github(() => ok(policy({ rules: [{ type, parameters: null }] })), answer).gh, ref, 'me')
  for (const may of ['always', 'pull_requests_only', 'exempt', undefined]) await bypass(ruled('CODE_SCANNING', rest({ current_user_can_bypass: may })))
  assert.equal(((await ruled('CODE_SCANNING', rest({ current_user_can_bypass: 'never' }))) as MergeInfo).method, 'SQUASH')
  assert.equal(((await ruled('DELETION', rest({ current_user_can_bypass: 'always' }))) as MergeInfo).method, 'SQUASH', 'a merge breaks no such rule')
  await assert.rejects(ruled('CODE_SCANNING', { code: 1, stdout: 'HTTP/2.0 500 Oops\nX: 1\n\n{}', stderr: '' }), (e: unknown) => e instanceof GhError)
  await assert.rejects(readMerge(github(() => ok(policy({ rules: [{ type: 'CODE_SCANNING', parameters: null, repositoryRuleset: null }] }))).gh, ref, 'me'), (e: unknown) => e instanceof GhError && e.code === 'mergePolicy' && e.detail === 'main') // a rule that names no ruleset
  const blocked = policy({ rules: [{ type: 'CODE_SCANNING', parameters: null }], pr: { mergeStateStatus: 'BLOCKED' } })
  assert.deepEqual(((await readMerge(github(() => ok(blocked), rest({ current_user_can_bypass: 'always' })).gh, ref, 'me')) as MergeInfo).block, { why: 'blocked' }, 'what blocks it is said first')
})

test('a policy read that fails is told only where the viewer could merge', async () => {
  const half = (pr: object) => readMerge(github((query) => (query.includes('viewerDefaultMergeMethod') ? { code: 1, stdout: `HTTP/2.0 200 OK\nX: 1\n\n${JSON.stringify({ errors: [{ type: 'FORBIDDEN', message: 'no' }] })}`, stderr: '' } : ok(policy({ pr })))).gh, ref, 'me')
  assert.equal(await half({ reviewDecision: null, latestOpinionatedReviews: { nodes: [] } }), 'unapproved')
  await assert.rejects(half({ reviewDecision: null, ...approvedBy('me') }), /gh\.err\.forbidden/)
})

test('a merge queue is named instead of a direct merge', async () => {
  assert.equal((await info({ pr: { isMergeQueueEnabled: true } })).queue, 'required')
  assert.equal((await info({ rules: [{ type: 'MERGE_QUEUE', parameters: null }] })).queue, 'required')
  assert.equal((await info({ pr: { isMergeQueueEnabled: true, isInMergeQueue: true } })).queue, 'in')
})

test('merging is offered only on an open, approved PR the viewer can write to', async () => {
  assert.equal(await read({ pr: { isDraft: true } }), 'closed')
  assert.equal(await read({ pr: { state: 'MERGED' } }), 'merged')
  assert.equal(await read({ pr: { state: 'CLOSED' } }), 'closed')
  for (const viewerPermission of ['READ', 'TRIAGE', null]) assert.equal(await read({ repo: { viewerPermission } }), 'forbidden')
  assert.equal(await read({ repo: { isArchived: true } }), 'forbidden')
})

test('where no review is required, anybody’s standing approval is enough', async () => {
  const reviews = (...states: string[]) => ({ pr: { reviewDecision: null, latestOpinionatedReviews: { nodes: states.map((state, i) => ({ state, author: { login: `r${i}` }, commit: { oid: HEAD } })) } } })
  const got = await info(reviews('APPROVED'))
  assert.deepEqual([got.method, got.block, got.older], ['SQUASH', undefined, undefined], 'also for the author, who cannot approve')
  for (const none of [reviews(), reviews('DISMISSED'), reviews('CHANGES_REQUESTED')]) assert.equal(await read(none), 'unapproved')
  assert.deepEqual((await info(reviews('APPROVED', 'CHANGES_REQUESTED'))).block, { why: 'changes' })
  // GitHub keeps an approval when commits follow it.
  const older = await info({ pr: { reviewDecision: null, ...approvedBy('you', BASE) } })
  assert.deepEqual([older.block, older.older], [undefined, true])
  // Withdrawn right before the write: no rule of GitHub holds it there.
  for (const last of [reviews(), reviews('APPROVED', 'CHANGES_REQUESTED')]) assert.deepEqual(await press({ policy: reviews('APPROVED'), last }), { out: 'mergeChanged', merges: [] })
})

test('each reason it cannot be merged now is named', async () => {
  const block = async (s: State) => (await info(s)).block
  const checks = (...nodes: unknown[]) => ({ statusCheckRollup: { contexts: list(nodes) } })
  assert.equal(await block({}), undefined)
  assert.deepEqual(await block({ pr: { mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' } }), { why: 'conflicts' })
  assert.deepEqual(await block({ pr: { reviewDecision: 'CHANGES_REQUESTED', ...approvedBy('me') } }), { why: 'changes' })
  assert.deepEqual(await block({ pr: { reviewDecision: 'REVIEW_REQUIRED', ...approvedBy('me') } }), { why: 'approvals' })
  assert.deepEqual(await block({ pr: checks(run('a', 'FAILURE', true), run('b', 'CANCELLED', true), run('c', 'SUCCESS', true)) }), { why: 'failed', n: 2 }, 'blocked by the facts even where GitHub says CLEAN')
  assert.deepEqual(await block({ pr: checks(run('a', null, true), { __typename: 'StatusContext', context: 'x', state: 'PENDING', createdAt: '', isRequired: true }) }), { why: 'running', n: 2 })
  assert.deepEqual(await block({ rules: [{ type: 'REQUIRED_STATUS_CHECKS', parameters: { requiredStatusChecks: [{ context: 'a' }, { context: 'never ran' }] } }], pr: checks(run('a', 'SUCCESS', true)) }), { why: 'running', n: 1 })
  assert.equal(await block({ pr: checks(run('a', 'FAILURE', true, '2026-12-23T00:00:00Z'), run('a', 'SUCCESS', true, '2026-12-23T01:00:00Z')) }), undefined, 'a rerun replaces its earlier run')
  assert.deepEqual(await block({ pr: checks(run('a', 'FAILURE', true, '2026-12-23T00:00:00Z'), run('a', 'SUCCESS', false, '2026-12-23T01:00:00Z')) }), { why: 'failed', n: 1 }, 'an optional check of the same name does not hide it')
  assert.deepEqual(await block({ rules: [{ type: 'REQUIRED_STATUS_CHECKS', parameters: { requiredStatusChecks: [{ context: 'a' }] } }], pr: checks(run('a', 'SUCCESS')) }), { why: 'running', n: 1 }, 'nor stands for one that never ran')
  const open = { reviewThreads: list([{ isResolved: false }, { isResolved: true }]) }
  assert.deepEqual(await block({ rules: [pulls(['SQUASH'], true)], pr: open }), { why: 'threads', n: 1 })
  assert.equal(await block({ rules: [pulls(['SQUASH'])], pr: open }), undefined, 'open conversations block only where they must be resolved')
  assert.deepEqual(await block({ pr: { mergeStateStatus: 'BEHIND' } }), { why: 'behind' })
  assert.deepEqual(await block({ pr: { mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN' } }), { why: 'checking' })
  assert.deepEqual(await block({ pr: { mergeStateStatus: 'BLOCKED' } }), { why: 'blocked' })
})

test('optional failures do not block and are named, over every page of checks', async () => {
  const { gh } = github((query) => query.includes('$after')
    ? ok({ viewer: { login: 'me' }, repository: { pullRequest: { statusCheckRollup: { contexts: list([run('lint', 'FAILURE')]) } } } })
    : ok(policy({ pr: { mergeStateStatus: 'UNSTABLE', statusCheckRollup: { contexts: list([run('test', 'SUCCESS', true), run('skipped', 'SKIPPED'), run('slow', null)], 'p1') } } })))
  const got = (await readMerge(gh, ref, 'me')) as MergeInfo
  assert.equal(got.block, undefined)
  assert.deepEqual(got.checks, { passed: 1, running: 1, failing: ['lint'] })
})

const seen: Seen = { expectedHead: HEAD, diff: { head: HEAD, baseSha: BASE, baseRef: 'main' }, pending: null, viewer: 'me' }
const squash = { op: 'merge' as const, method: 'SQUASH' as const, base: 'main', methods: ['MERGE', 'SQUASH', 'REBASE'] as MergeMethod[] }
/** Presses merge while GitHub is as `at` says; `last`: the policy in the read right before the write; `states`: the PR's state in each read after the write. */
async function press(at: { pr?: object; viewer?: string; policy?: State; last?: State; stacked?: boolean; answer?: Awaited<ReturnType<Exec>>; states?: string[] } = {}, m = squash) {
  const states = at.states ?? []
  const fake = github((query) => {
    if (query.startsWith('mutation')) return at.answer ?? ok({ mergePullRequest: { pullRequest: { state: 'MERGED' } } })
    if (query.includes('bottom: entries') && at.stacked) return ok(policy({ pr: { stack: {
      number: 4, size: 1, baseRefName: 'main',
      bottom: { nodes: [{ pullRequest: { baseRef: { rules: { totalCount: 0, nodes: [] } } } }] },
      entries: { nodes: [{ position: 1, pullRequest: { number: 7, headRefOid: HEAD, state: 'OPEN', mergeable: 'MERGEABLE' } }] }
    } } }))
    if (query.includes('viewerDefaultMergeMethod')) return ok(policy(at.policy))
    if (query.includes('mergeStateStatus')) {
      const last = policy(at.last ?? at.policy)
      if (!query.includes('baseRefName')) last.repository.pullRequest.baseRefName = ''
      return ok({ ...last, repository: { ...last.repository, pullRequest: { ...last.repository.pullRequest, stack: at.stacked ? { number: 4 } : null } } })
    }
    return ok(meta(fake.merges().length ? { state: states.length > 1 ? states.shift() : states[0] } : at.pr, at.viewer))
  })
  const out = await mutate(fake.gh, ref, seen, m).catch((e: GhError) => e.code)
  return { out, merges: fake.merges() }
}

test('a merge sends the head under review, the method and nothing that bypasses a rule', async () => {
  const { out, merges } = await press()
  assert.deepEqual(out, {})
  assert.deepEqual(merges.map((x) => x.vars), [{ pr: 'PR_1', head: HEAD, method: 'SQUASH' }])
})

test('nothing is merged when what the person saw no longer holds', async () => {
  const refused = async (code: string, at: Parameters<typeof press>[0], m?: typeof squash) => assert.deepEqual(await press(at, m), { out: code, merges: [] }, code)
  await refused('mergeChanged', { stacked: true })
  await refused('stale', { pr: { headRefOid: 'c'.repeat(40) } })
  await refused('stale', { policy: { pr: { headRefOid: 'c'.repeat(40) } } }) // pushed between the two reads
  await refused('account', { viewer: 'other' })
  await refused('invalid', { pr: { baseRefName: 'release' } })
  await refused('mergeChanged', { policy: { pr: { baseRefName: 'release' } } })
  await refused('mergeChanged', { last: { pr: { baseRefName: 'release' } } }) // moved after the rules were read
  await refused('mergeChanged', { policy: { repo: { squashMergeAllowed: false } } })
  await refused('mergeChanged', { policy: { repo: { rebaseMergeAllowed: false } } }) // still allowed, but not the policy shown
  await refused('mergeChanged', { policy: { pr: { isMergeQueueEnabled: true } } })
  await refused('mergeChanged', { policy: { pr: { state: 'MERGED' } } })
  await refused('forbidden', { policy: { repo: { viewerPermission: 'READ' } } })
  await refused('mergePolicy', { policy: { rules: [pulls(null)] } })
})

test('a lost answer reads the PR again and never merges twice', async () => {
  const answer = { code: -1, stdout: '', stderr: 'timed out' }
  const lost = async (states: string[]) => {
    const { out, merges } = await press({ answer, states })
    assert.equal(merges.length, 1)
    return out
  }
  assert.deepEqual(await lost(['MERGED']), { reconciled: true })
  assert.deepEqual(await lost(['OPEN', 'MERGED']), { reconciled: true }, 'GitHub was still merging')
  assert.equal(await lost(['OPEN']), 'unknownOutcome', 'it may still go through')
  assert.equal(await lost(['CLOSED']), 'mergeChanged')
  // GitHub's own timeout comes as an error without a type; a refusal has one.
  const said = (error: object) => ({ code: 1, stdout: `HTTP/2.0 200 OK\nX: 1\n\n${JSON.stringify({ data: { mergePullRequest: null }, errors: [error] })}`, stderr: '' })
  assert.deepEqual((await press({ answer: said({ message: 'Something went wrong while executing your query. This may be the result of a timeout.' }), states: ['MERGED'] })).out, { reconciled: true })
  assert.equal((await press({ answer: said({ type: 'UNPROCESSABLE', message: 'Pull Request is not mergeable' }), states: ['OPEN'] })).out, 'graphql')
})

type Tabs = { readingCreate(): Promise<boolean>; sendCreate(i: number, id: string): Promise<import('./github').Applied | string>; poll(i: number, uuid: string): Promise<import('./gh-model').StackMergeResult>; reply(i: number): Promise<import('./github').Applied>; reopen(i: number): Promise<void>; stack(i: number, refresh?: true): Promise<{ unread?: true; stack?: import('./gh-model').PrStack; result?: import('./gh-model').StackMergeResult }>; sendStack(i: number, id: string, stack: import('./gh-model').PrStack): Promise<import('./github').Applied | string>; phase(name: string): Promise<void>; send: (tab: number, id: string) => Promise<string | undefined>; info: (tab: number, lost?: { head: string; at: number }) => Promise<MergeInfo | undefined>; merges: () => Promise<string>; land: (state?: 'CLOSED') => Promise<void>; told: () => unknown[] }
/** Two tabs of one PR on the real worker, with a `gh` whose merge says so (or, `lost`, times out and lands only with `land`). */
async function twoTabs(lost: boolean, go: (tabs: Tabs) => Promise<void>, pr = {}, stacked = false) {
  const { root } = await makeRepo()
  const bin = await mkdtemp(join(tmpdir(), 'fake-gh-'))
  const log = join(bin, 'merges'), merged = join(bin, 'merged')
  await writeFile(log, '')
  await writeFile(join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs')
if (process.argv[2] === 'config') { process.stdout.write('me'); process.exit() }
const input = process.argv.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : {}
const { query, variables } = input
const stackMode = ${stacked}
const uuid = '630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42'
const phaseFile = ${JSON.stringify(join(bin,'phase'))}
const phase = fs.existsSync(phaseFile) ? fs.readFileSync(phaseFile, 'utf8') : ''
const reply = (status, payload) => { process.stdout.write('HTTP/2.0 ' + status + ' Test\\nX: 1\\n\\n' + JSON.stringify(payload)); process.exit(status >= 400 ? 1 : 0) }
if (stackMode && process.argv.at(-1) === 'repos/o/r/stacks') {
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(input.pull_requests))
  if (phase === 'create-lost' || phase === 'create-wait') process.exit(1)
  if (phase === 'create-refused') reply(422, { message: 'Validation failed' })
  if (phase === 'create-shaped') reply(201, { number: 4, pull_requests: [null] })
  process.stdout.write('HTTP/2.0 201 Test\\nX: 1\\n\\n{')
  process.exit()
}
if (stackMode && process.argv.at(-1).startsWith('repos/o/r/stacks?')) reply(200, [])
if (stackMode && query?.includes('pullRequests(states: OPEN')) {
  reply(200, { data: { viewer: { login: 'me' }, repository: { viewerPermission: 'WRITE', isArchived: false,
    defaultBranchRef: { name: 'main' }, pullRequests: { pageInfo: { hasNextPage: false }, nodes: [6, 7, 8].map((number) => ({
      number, title: 'Cart', headRefName: 'cart/' + number, baseRefName: number === 6 ? 'main' : 'cart/' + (number - 1),
      headRefOid: ${JSON.stringify(HEAD)}, isCrossRepository: false, stack: null, stackEntry: null
    })) } } } })
}
if (stackMode && process.argv.at(-1).endsWith('/merge-async')) {
  fs.appendFileSync(${JSON.stringify(log)}, 'x')
  if (phase === 'lost') process.exit(1)
  if (phase === 'json') { process.stdout.write('HTTP/2.0 202 Test\\nX: 1\\n\\n{'); process.exit() }
  if (phase === 'refused') reply(422, { message: 'Validation failed' })
  if (phase === 'draft') reply(400, { status: 'failed', details: { message: 'Draft PR' } })
  if (phase === '404') reply(404, { message: 'Not Found' })
  if (phase === '200') reply(200, { status: 'merged', details: { message: 'Merged', sha: ${JSON.stringify(HEAD)} } })
  reply(phase === '409' ? 409 : 202, { status: 'pending', details: { message: 'Accepted', uuid, expected_head_sha: input.sha } })
}
if (stackMode && process.argv.at(-1).endsWith(uuid)) {
  if (phase === 'poll-refused' || phase === 'unstacked') reply(200, { status: 'failed', details: { message: 'The stack changed' } })
  if (phase === 'expired') reply(404, { message: 'Not Found' })
  if (phase === 'offline') process.exit(1)
  reply(200, { status: ['landed', 'final-unread'].includes(phase) ? 'merged' : 'pending', details: { message: phase, uuid } })
}
const say = (data) => process.stdout.write('HTTP/2.0 200 OK\\nX: 1\\n\\n' + JSON.stringify({ data }))
const empty = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
const merged = ${JSON.stringify(merged)}, state = fs.existsSync(merged) ? fs.readFileSync(merged, 'utf8') : 'OPEN'
if (stackMode && query.includes('entries(first: 100)')) {
  if (phase === 'final-unread' || phase === 'unread') process.exit(1)
  const p = ${JSON.stringify(policy())}
  const layers = [6, 7].map((number) => ({ position: number - 5, pullRequest: {
    number, title: 'Cart', headRefName: 'cart/' + number, baseRefName: number === 6 ? 'main' : 'cart/6',
    headRefOid: phase === 'pushed' ? 'c'.repeat(40) : ${JSON.stringify(HEAD)}, state: number === 7 && phase === 'closed' ? 'CLOSED' : number === 7 && phase === 'landed' ? 'MERGED' : 'OPEN',
    mergeStateStatus: 'CLEAN', isDraft: false, isInMergeQueue: false, isMergeQueueEnabled: false
  } }))
  p.repository.pullRequest.stack = phase === 'unstacked' || (phase.startsWith('create-') && phase !== 'create-visible') ? null : { number: 4, size: 2, baseRefName: 'main', entries: { nodes: layers } }
  if (phase === 'create-wait' && fs.readFileSync(${JSON.stringify(log)}, 'utf8')) {
    fs.writeFileSync(${JSON.stringify(log + '.read')}, 'reading')
    const deadline = Date.now() + 8000
    const waiting = setInterval(() => {
      if (fs.readFileSync(phaseFile, 'utf8') === 'create-wait' && Date.now() < deadline) return
      clearInterval(waiting)
      say(p)
    }, 10)
  } else say(p)
}
else if (stackMode && query.includes('p6: pullRequest')) say({ viewer: { login: 'me' }, repository: { p6: { state: 'OPEN' }, p7: { state: 'OPEN' } } })
else if (query.includes('addPullRequestReviewThreadReply')) say({ addPullRequestReviewThreadReply: { comment: {
  id: 'C1', body: variables.body, url: 'https://github.com/o/r/pull/7#discussion_r1', author: { login: 'me' }, state: 'SUBMITTED'
} } })
else if (query.startsWith('mutation')) {
  fs.appendFileSync(${JSON.stringify(log)}, 'x')
  if (${lost}) process.exit(1)
  fs.writeFileSync(merged, 'MERGED')
  setTimeout(() => say({ mergePullRequest: { pullRequest: { state: 'MERGED' } } }), 200)
}
else if (query.includes('mergeStateStatus')) { const p = ${JSON.stringify(policy({ pr }))}; p.repository.pullRequest.state = state; p.repository.pullRequest.stack = null; say(p) }
else { const m = ${JSON.stringify(meta())}; Object.assign(m.repository.pullRequest, { state, reviewThreads: empty, files: empty }); say(m) }
`)
  await chmod(join(bin, 'gh'), 0o755)
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  try {
    const fixture = parseReview(await readFile(fileURLToPath(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url)), 'utf8'))
    assert.ok(fixture.ok)
    const github = { owner: 'o', repo: 'r', number: 7, url: 'https://github.com/o/r/pull/7', headSha: HEAD, baseSha: BASE, baseRef: 'main' }
    const review = { ...fixture.review, id: 'gh-o-r-7', findings: [], github }
    const file = join(root, '.orca', 'reviews', `gh-o-r-7${REVIEW_EXT}`)
    await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
    await writeFile(file, serializeReview(review))
    const workspace = { id: 'w', kind: 'worktree', name: 'w', path: root, branch: 'feature', hostId: 'local' }
    const worker = await mountWorker(main, { host: mockHost({ results: {
      'workspace.list': { workspaces: [workspace], truncated: false },
      'workspace.readContext': { workspaceId: 'w', branch: 'feature', displayName: 'w', terminals: [] }
    } }) })
    try {
      const editor = { panel: 'editor' }
      assert.deepEqual(await worker.request('prs.account', {}), { ok: true, value: 'me' })
      const tabs = [{ verdictFrame: 'first-tab-frame' }, { verdictFrame: 'second-tab-frame' }]
      const keys: string[] = []
      const load = async (i: number) => {
        const tab = tabs[i]!
        await worker.request('review.bind', { ...tab, id: review.id, title: review.title, findingIds: [], tags: await tagsOf(file) }, editor)
        const target = stacked && i ? { ...github, number: 6, url: 'https://github.com/o/r/pull/6' } : github
        keys[i] = (await worker.request('gh.load', { ...tab, github: target }, editor) as GhLoad).key
      }
      await load(0)
      await load(1)
      await go({
        readingCreate: async () => {
          for (let attempt = 0; attempt < 200; attempt++) {
            if (await readFile(log + '.read', 'utf8').catch(() => '')) return true
            await sleep(25)
          }
          return false
        },
        sendCreate: (i, id) => worker.request('gh.mutate', { ...tabs[i]!, key: keys[i]!, id, ...seen, mutation: {
          op: 'createStack', through: 7, offer: { base: 'main', entries: [6, 7, 8].map((number) => ({ number, title: 'Cart', branch: `cart/${number}`, head: HEAD, state: 'OPEN' as const })) }
        } }, editor).catch((e: Error) => /gh\.err\.\w+/.exec(e.message)?.[0] ?? e.message),
        reopen: async (i) => {
          tabs[i] = { verdictFrame: `reopened-tab-${i}` }
          await load(i)
        },
        poll: (i, uuid) => worker.request('gh.stackPoll', { ...tabs[i]!, key: keys[i]!, uuid }, editor),
        stack: (i, refresh) => worker.request('gh.stack', { ...tabs[i]!, key: keys[i]!, ...(refresh ? { refresh } : {}) }, editor),
        reply: (i) => worker.request('gh.mutate', { ...tabs[i]!, key: keys[i]!, id: 'reply', ...seen,
          mutation: { op: 'reply', threadId: 'T1', body: 'Still reviewing this.' } }, editor),
        phase: (name) => writeFile(join(bin, 'phase'), name),
        sendStack: (i, id, stack) => worker.request('gh.mutate', { ...tabs[i]!, key: keys[i]!, id, ...seen, mutation: { op: 'mergeStack', stack } }, editor).catch((e: Error) => /gh\.err\.\w+/.exec(e.message)?.[0] ?? e.message),
        send: (i, id) => worker.request('gh.mutate', { ...tabs[i]!, key: keys[i]!, id, ...seen, mutation: squash }, editor).then(() => 'merged', (e: Error) => /gh\.err\.\w+/.exec(e.message)?.[0]),
        info: async (i, lost) => (await worker.request('gh.mergeInfo', { ...tabs[i]!, key: keys[i]!, ...(lost ? { lost } : {}) }, editor)).info,
        merges: () => readFile(log, 'utf8'),
        land: (state) => writeFile(merged, state ?? 'MERGED'),
        told: () => worker.posts.filter((x) => x.event === 'prs.reviewed').map((x) => x.payload)
      })
    } finally {
      await worker.deactivate()
    }
  } finally {
    process.env.PATH = path
    await cliGone()
    await Promise.all([root, bin].map((x) => rm(x, { recursive: true, force: true, maxRetries: 5 })))
  }
}

test('two tabs and a repeated request merge once, and the sidebar is told', () => twoTabs(false, async ({ send, info, merges, told }) => {
  assert.equal((await info(0))?.method, 'SQUASH')
  const [press, again, other] = await Promise.all([send(0, 'press'), send(0, 'press'), send(1, 'other tab')])
  assert.equal(press, again)
  assert.deepEqual([press, other].sort(), ['gh.err.busy', 'merged'], 'whichever comes first')
  assert.deepEqual(told(), [{ account: 'me', key: 'o/r', merged: 7 }], 'the sidebar drops that PR')
  assert.equal(await send(1, 'other tab later'), 'gh.err.mergeChanged')
  assert.equal(await merges(), 'x', 'one merge')
  assert.equal(await info(1), undefined, 'not offered any more')
}))

test('while nobody knows whether a merge went through, no tab can send another', () => twoTabs(true, async ({ send, info, merges, land, told }) => {
  assert.equal(await send(0, 'press'), 'gh.err.unknownOutcome')
  assert.deepEqual([(await info(0))?.block?.why, (await info(1))?.block?.why], ['unknown', 'unknown'])
  assert.equal(await send(1, 'other tab'), 'gh.err.unknownOutcome')
  assert.equal(await merges(), 'x', 'one merge')
  await land()
  assert.equal(await info(1), undefined)
  assert.deepEqual(told(), [{ account: 'me', key: 'o/r', merged: 7 }], 'the sidebar is told once it is known')
}))

test('the sidebar is not told of a merge that did not happen', async () => {
  await twoTabs(false, async ({ info, land, told }) => {
    assert.equal((await info(0, { head: HEAD, at: Date.now() }))?.block?.why, 'unknown')
    assert.deepEqual(told(), [])
    await land('CLOSED')
    assert.equal(await info(0), undefined)
    assert.deepEqual(told(), [{ account: 'me', key: 'o/r' }], 'closed without a merge: only read again')
  })
  await twoTabs(false, async ({ send, told }) => {
    assert.equal(await send(0, 'press'), 'gh.err.mergeChanged')
    assert.deepEqual(told(), [])
  }, { isMergeQueueEnabled: true })
})

test('a tab that lost an older merge does not open the lock of a newer one', () => twoTabs(true, async ({ send, info, merges }) => {
  assert.equal(await send(0, 'press'), 'gh.err.unknownOutcome')
  assert.equal((await info(1, { head: 'c'.repeat(40), at: Date.now() - 60_000 }))?.block?.why, 'unknown')
  assert.equal(await send(1, 'other tab'), 'gh.err.unknownOutcome')
  assert.equal(await merges(), 'x', 'one merge')
}))

test('a lost merge that GitHub still shows open minutes later can be sent again, from any tab', () => twoTabs(true, async ({ send, info, merges }) => {
  const now = Date.now
  try {
    const first = { head: HEAD, at: now() }
    assert.equal(await send(0, 'press'), 'gh.err.unknownOutcome')
    Date.now = () => now() + 2 * 60_000
    assert.equal((await info(0, first))?.block?.why, 'unknown', 'too early')
    Date.now = () => now() + 10 * 60_000
    assert.equal(await send(1, 'unread'), 'gh.err.unknownOutcome', 'not before GitHub was read')
    assert.equal(await merges(), 'x')
    assert.equal((await info(1))?.block, undefined)
    assert.equal((await info(0, { head: HEAD, at: Date.now() }))?.block, undefined, 'the tab that sent it does not lock it again')
    assert.equal(await send(1, 'again'), 'gh.err.unknownOutcome')
    assert.equal(await merges(), 'xx')
    assert.equal((await info(0, first))?.block?.why, 'unknown', 'the second one has its own time')
    assert.equal(await send(0, 'third'), 'gh.err.unknownOutcome')
    assert.equal(await merges(), 'xx')
  } finally {
    Date.now = now
  }
}))

test('a clock set back does not hold a lost merge for longer', () => twoTabs(true, async ({ send, info }) => {
  const now = Date.now
  try {
    assert.equal(await send(0, 'press'), 'gh.err.unknownOutcome')
    assert.equal((await info(0))?.block?.why, 'unknown')
    Date.now = () => now() - 60 * 60_000
    assert.equal((await info(0))?.block, undefined)
  } finally {
    Date.now = now
  }
}))

test('the editor names a lost merge to a worker that restarted, for that head and time only', () => twoTabs(false, async ({ info }) => {
  assert.equal((await info(0, { head: HEAD, at: Date.now() }))?.block?.why, 'unknown')
  assert.equal((await info(0, { head: 'c'.repeat(40), at: Date.now() }))?.block?.why, 'unknown', 'an older one changes nothing')
}))

test('a merge lost long ago, or of another head, locks nothing', () => twoTabs(false, async ({ info }) => {
  assert.equal((await info(0, { head: 'c'.repeat(40), at: Date.now() }))?.block, undefined)
  assert.equal((await info(0, { head: HEAD, at: Date.now() - 600_000 }))?.block, undefined)
}))

test('the sending tab can read a refusal after another tab reads the list and the stack is gone', () => twoTabs(false, async ({ stack, poll, sendStack, reply, phase, merges }) => {
  const upper = (await stack(0)).stack!
  await phase('409')
  const accepted = await sendStack(0, 'stack-1', upper)
  assert.ok(typeof accepted === 'object' && accepted.stackResult?.existing)
  const uuid = accepted.stackResult.uuid!
  await phase('poll-refused')
  assert.equal('result' in await stack(1), false)
  assert.equal((await reply(1)).saved?.comments?.[0]?.body, 'Still reviewing this.')
  assert.deepEqual(await poll(0, uuid), { status: 'failed', message: 'The stack changed' })
  await phase('unstacked')
  assert.deepEqual(await stack(0), {})
  assert.deepEqual(await poll(0, uuid), { status: 'failed', message: 'The stack changed' })
  assert.equal(await merges(), 'x')
}, {}, true))

test('a lost creation keeps its lock through the first read and warns an old preview', () => twoTabs(false, async ({ readingCreate, stack, sendCreate, phase, merges }) => {
  await phase('create-wait')
  const first = sendCreate(0, 'lost')
  try {
    assert.equal(await readingCreate(), true)
    assert.equal(await sendCreate(1, 'while-reading'), 'gh.err.busy')
  } finally {
    await phase('unstacked')
  }
  assert.equal(await first, 'gh.err.unknownOutcome')
  assert.equal(await sendCreate(1, 'old-preview'), 'gh.err.unknownOutcome')
  assert.equal(await merges(), '[6,7]')
  await phase('create-visible')
  assert.equal((await stack(1, true)).result, undefined)
  const updated = await sendCreate(0, 'old-preview-after-read')
  assert.equal(typeof updated === 'object' && updated.stackChanged?.number, 4)
  assert.equal(await merges(), '[6,7]')
}, {}, true))

test('worker keeps a creation warning until a fresh read, including a wrongly shaped 201', () => twoTabs(false, async ({ stack, sendCreate, phase, merges }) => {
  await phase('create-refused')
  assert.equal(await sendCreate(0, 'refused'), 'gh.err.invalid')
  for (const mode of ['create-broken', 'create-shaped', 'create-lost']) {
    await phase(mode)
    assert.equal(await sendCreate(0, mode), 'gh.err.unknownOutcome')
    assert.deepEqual((await stack(1)).result, { status: 'unknown', creation: true })
    await phase('unread')
    assert.equal((await stack(1, true)).result?.status, 'unknown')
    await phase('unstacked')
    assert.deepEqual(await stack(1, true), {})
  }
  assert.equal(await merges(), '[6,7][6,7][6,7][6,7]')
}, {}, true))

test('worker reports final async merge answers and holds broken or lost answers', async () => {
  for (const [answer, expected] of [
    ['404', 'gh.err.notFound'], ['refused', 'gh.err.invalid'],
    ['draft', { status: 'failed', message: 'Draft PR' }], ['200', { status: 'merged' }],
    ['202', { status: 'pending', uuid: '630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42' }],
    ['json', { status: 'unknown' }], ['lost', { status: 'unknown' }]
  ] as const) {
    await twoTabs(false, async ({ stack, sendStack, phase, merges }) => {
      const upper = (await stack(0)).stack!
      await phase(answer)
      const result = await sendStack(0, 'first', upper)
      assert.deepEqual(typeof result === 'string' ? result : result.stackResult, expected)
      assert.equal('result' in await stack(1), false)
      assert.equal(await merges(), 'x')
    }, {}, true)
  }
})
