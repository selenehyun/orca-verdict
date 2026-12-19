// The gh adapter against recorded-shape fixtures: a fake `gh` that answers like `gh api --include`.
import { assert, test } from 'orca/testing'
import { GhError, GitHub, branchPr, openPrOfBranch, repoOf, buildRemoteReview, fetchAvatar, listThreads, listViewed, mutate, prMeta, readBefore, type Exec, type Mutation, type WriteContext } from './github'
import { codeOf } from './i18n'
import { parseReview, serializeReview } from './format'
import type { PrMeta } from './gh-model'

const http = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  `HTTP/2.0 ${status} X\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${typeof body === 'string' ? body : JSON.stringify(body)}`
type Call = { path: string; query?: string; vars?: Record<string, unknown>; args: string[] }
/** A fake gh: `route` gets each call (path, GraphQL query and variables) and answers stdout. */
function fake(route: (c: Call) => string | { code?: number; stdout?: string; stderr?: string }) {
  const calls: Call[] = []
  const exec: Exec = async (args, stdin) => {
    const path = args[args.length - 1]
    const body = stdin ? (JSON.parse(stdin) as { query?: string; variables?: Record<string, unknown> }) : {}
    const c = { path, query: body.query, vars: body.variables, args }
    calls.push(c)
    const r = route(c)
    return typeof r === 'string' ? { code: 0, stdout: r, stderr: '' } : { code: r.code ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
  }
  return { exec, calls }
}
const noSleep = async () => {}
const ref = { owner: 'o', repo: 'r', number: 7 }
const comment = (id: string, body = id, author = 'me', createdAt = '2026-12-18T00:00:00Z') => ({ id, body, createdAt, url: `https://github.com/o/r/pull/7#${id}`, state: 'SUBMITTED', viewerCanUpdate: true, viewerCanDelete: true, diffHunk: '@@ -1 +1 @@', author: { login: author } })
const threadNode = (id: string, comments: unknown[], hasNext = false, extra = {}) => ({ id, path: 'a.ts', subjectType: 'LINE', line: 2, startLine: null, diffSide: 'RIGHT', startDiffSide: null, originalLine: 2, originalStartLine: null, isResolved: false, isOutdated: false, viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: false, comments: { nodes: comments, pageInfo: { hasNextPage: hasNext, endCursor: hasNext ? `${id}-c1` : null } }, ...extra })
const pr: PrMeta = { id: 'PR_1', owner: 'o', repo: 'r', number: 7, url: 'https://github.com/o/r/pull/7', title: 't', state: 'OPEN', isDraft: true, reviewDecision: null, baseSha: 'b'.repeat(40), headSha: 'a'.repeat(40), viewer: 'me' }
/** What a write goes by when the screen shows GitHub as it is (`over.pr`), but for `over`. */
const ctx = (over: Partial<WriteContext> = {}): WriteContext => ({ pr, expectedHead: pr.headSha, diff: { head: pr.headSha, baseSha: pr.baseSha }, pending: over.pr?.pending ?? null, before: { ids: new Set() }, ...over })

test('REST lists follow every Link page', async () => {
  const { exec, calls } = fake((c) =>
    c.path.endsWith('page=2') ? http(200, [{ n: 3 }]) : http(200, [{ n: 1 }, { n: 2 }], { Link: '<https://api.github.com/repos/o/r/pulls/7/files?per_page=100&page=2>; rel="next"' })
  )
  const got = await new GitHub(exec).restAll<{ n: number }>('repos/o/r/pulls/7/files?per_page=100')
  assert.deepEqual(got.items.map((x) => x.n), [1, 2, 3])
  assert.equal(got.more, false)
  assert.equal(calls.length, 2)
  assert.ok(calls[0].args.includes('X-GitHub-Api-Version: 2022-11-28'))
  // CRLF headers in any case; a next page off api.github.com is never followed.
  const off = fake(() => `HTTP/2.0 200 OK\r\nlink: <https://evil.com/x?page=2>; rel="next"\r\n\r\n[{"n":1}]`)
  assert.deepEqual(await new GitHub(off.exec).restAll('x'), { items: [{ n: 1 }], more: false })
  assert.equal(off.calls.length, 1)
})

test('threads: every thread page and every nested comment page (by the thread node id)', async () => {
  const { exec, calls } = fake((c) => {
    if (c.query?.includes('node(id: $id)')) {
      assert.equal(c.vars!.id, 'T1')
      return c.vars!.after === 'T1-c1'
        ? http(200, { data: { node: { comments: { nodes: [comment('c2')], pageInfo: { hasNextPage: true, endCursor: 'T1-c2' } } } } })
        : http(200, { data: { node: { comments: { nodes: [comment('c3')], pageInfo: { hasNextPage: false, endCursor: null } } } } })
    }
    const page2 = c.vars!.after === 'p1'
    const nodes = page2 ? [threadNode('T2', [{ ...comment('d1'), author: null }])] : [threadNode('T1', [comment('c1')], true)]
    return http(200, { data: { repository: { pullRequest: { reviewThreads: { nodes, pageInfo: { hasNextPage: !page2, endCursor: page2 ? null : 'p1' } } } } } })
  })
  const threads = await listThreads(new GitHub(exec), ref)
  assert.deepEqual(threads.map((t) => [t.id, t.comments.map((c) => c.id)]), [['T1', ['c1', 'c2', 'c3']], ['T2', ['d1']]])
  assert.equal(threads[1].comments[0].author, undefined, 'a deleted account (author null) is kept')
  assert.equal(threads[1].comments[0].avatarUrl, undefined)
  assert.equal(calls.length, 4)
})

test('comments carry the author avatar URL; the worker reads only GitHub avatar images as data URIs', async () => {
  const gh = new GitHub(fake((c) => http(200, { data: { repository: { pullRequest: { reviewThreads: { nodes: [threadNode('T1', [{ ...comment('c1'), author: { login: 'me', avatarUrl: 'https://avatars.githubusercontent.com/u/1?s=40&v=4' } }])], pageInfo: { hasNextPage: false } } } } } })).exec)
  const [t] = await listThreads(gh, { owner: 'o', repo: 'r', number: 7 })
  assert.equal(t.comments[0].avatarUrl, 'https://avatars.githubusercontent.com/u/1?s=40&v=4')
  const seen: string[] = []
  const png = (type = 'image/png', status = 200, size = 3) => async (u: string) => (seen.push(u), new Response(new Uint8Array(size).fill(65), { status, headers: { 'content-type': type } }))
  assert.equal(await fetchAvatar('https://avatars.githubusercontent.com/u/1?s=40&v=4', png()), 'data:image/png;base64,QUFB')
  assert.equal(await fetchAvatar('https://evil.example/u/1', png()), undefined, 'another host is never fetched')
  assert.equal(await fetchAvatar('http://avatars.githubusercontent.com/u/1', png()), undefined, 'https only')
  assert.equal(await fetchAvatar('not a url', png()), undefined)
  assert.equal(seen.length, 1)
  assert.equal(await fetchAvatar('https://avatars.githubusercontent.com/u/1', png('text/html')), undefined, 'images only')
  assert.equal(await fetchAvatar('https://avatars.githubusercontent.com/u/1', png('image/png', 404)), undefined)
  assert.equal(await fetchAvatar('https://avatars.githubusercontent.com/u/1', png('image/png', 200, 300 * 1024)), undefined, 'size cap')
  assert.equal(await fetchAvatar('https://avatars.githubusercontent.com/u/1', async () => { throw new Error('offline') }), undefined)
})

test('viewed states across file pages', async () => {
  const { exec } = fake((c) => {
    const p2 = c.vars!.after === 'f1'
    return http(200, { data: { repository: { pullRequest: { files: { nodes: p2 ? [{ path: '__proto__', viewerViewedState: 'DISMISSED' }] : [{ path: 'a', viewerViewedState: 'VIEWED' }], pageInfo: { hasNextPage: !p2, endCursor: p2 ? null : 'f1' } } } } } })
  })
  assert.deepEqual(Object.entries(await listViewed(new GitHub(exec), ref)), [['a', 'VIEWED'], ['__proto__', 'DISMISSED']])
})

test('GraphQL errors fail the call even on HTTP 200; SAML ones say SSO', async () => {
  const gh = (body: unknown) => new GitHub(fake(() => http(200, body)).exec)
  const err = async (p: Promise<unknown>) => p.then(() => assert.fail('should throw'), (e: GhError) => e)
  assert.equal((await err(gh({ data: { x: 1 }, errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] }).graphql('q', {}))).code, 'notFound')
  assert.equal((await err(gh({ data: null, errors: [{ message: 'Resource protected by organization SAML enforcement.' }] }).graphql('q', {}))).code, 'sso')
  assert.equal((await err(gh({ errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }).graphql('q', {}))).code, 'rateLimited')
  const e = await err(gh({ errors: [{ type: 'UNPROCESSABLE', message: 'nope' }] }).graphql('q', {}))
  assert.equal(codeOf(e.message), 'gh.err.graphql', 'crosses the worker boundary as coded text')
})

test('HTTP errors: 401 auth, 403 + X-GitHub-SSO with its URL, 404, 422; no gh; not logged in', async () => {
  const one = async (route: Parameters<typeof fake>[0]) => new GitHub(fake(route).exec).request('x').then(() => assert.fail('throws'), (e: GhError) => e)
  assert.equal((await one(() => http(401, { message: 'Bad credentials' }))).code, 'auth')
  const sso = await one(() => http(403, { message: 'SAML' }, { 'X-GitHub-SSO': 'required; url=https://github.com/orgs/acme/sso?authorization_request=abc' }))
  assert.equal(sso.code, 'sso')
  assert.equal(sso.extra.url, 'https://github.com/orgs/acme/sso?authorization_request=abc')
  assert.equal((await one(() => http(404, { message: 'Not Found' }))).code, 'notFound')
  assert.equal((await one(() => http(422, { message: 'line must be part of the diff' }))).code, 'invalid')
  assert.equal((await one(() => ({ code: 4, stderr: 'To get started with GitHub CLI, please run:  gh auth login' }))).code, 'auth')
  const missing = await new GitHub(async () => ({ code: -1, stdout: '', stderr: '', missing: true })).request('x').catch((e: GhError) => e)
  assert.equal((missing as GhError).code, 'noGh')
})

test('rate limits: Retry-After, then the reset time, then a minute for a secondary limit', async () => {
  const now = 1_000_000
  const until = async (status: number, headers: Record<string, string>, body: unknown = '') => {
    const e = (await new GitHub(fake(() => http(status, body, headers)).exec, noSleep, () => now).request('x', { write: true }).catch((x: GhError) => x)) as GhError
    return e.code === 'rateLimited' ? e.extra.retryAt : e.code
  }
  assert.equal(await until(403, { 'Retry-After': '30' }), now + 30_000)
  assert.equal(await until(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000' }), 2_000_000)
  assert.equal(await until(403, {}, { message: 'You have exceeded a secondary rate limit' }), now + 60_000)
  assert.equal(await until(403, { 'x-ratelimit-remaining': '10' }, { message: 'Forbidden' }), 'forbidden')
  assert.equal(await until(429, {}), now + 60_000)
})

test('a read waits out a short limit and goes again; a long one and any write are reported', async () => {
  let n = 0
  const slept: number[] = []
  const { exec } = fake(() => (n++ === 0 ? http(429, { message: 'slow down' }, { 'Retry-After': '2' }) : http(200, { ok: 1 })))
  const gh = new GitHub(exec, async (ms) => void slept.push(ms), () => 0)
  assert.deepEqual(await gh.rest('x'), { ok: 1 })
  assert.deepEqual(slept, [2000])
  const long = new GitHub(fake(() => http(403, {}, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '3600' })).exec, noSleep, () => 0)
  const e = (await long.request('x').catch((x: GhError) => x)) as GhError
  assert.equal(e.code, 'rateLimited')
  assert.equal(e.extra.retryAt, 3_600_000)
  let writes = 0
  const w = new GitHub(fake(() => (writes++, http(429, {}, { 'Retry-After': '1' }))).exec, noSleep, () => 0)
  assert.equal(((await w.graphql('mutation', {}, { write: true }).catch((x: GhError) => x)) as GhError).code, 'rateLimited')
  assert.equal(writes, 1, 'a write is never sent again by itself')
})

// GitHub's state changing between what the person saw and the write: every mutation, one rule (changedSince).
test('a write is refused, sending nothing, when GitHub no longer matches what the person saw', async () => {
  const sent = async (m: Mutation, over: Partial<WriteContext>) => {
    const { exec, calls } = fake((c) => (c.path.includes('/compare/') ? http(200, { merge_base_commit: { sha: 'f'.repeat(40) } }) : http(422, { message: 'refused' })))
    const code = await mutate(new GitHub(exec), ref, ctx(over), m).then(() => 'ok', (e: GhError) => e.code)
    return calls.some((c) => c.query?.startsWith('mutation')) ? 'sent' : code
  }
  const was = { body: 'shown', state: 'PENDING' }
  const all = {
    thread: { op: 'thread', path: 'a', body: 'x' }, single: { op: 'single', path: 'a', body: 'x', anchor: { line: 1, side: 'RIGHT' } }, reply: { op: 'reply', threadId: 'T', body: 'x' },
    resolve: { op: 'resolve', threadId: 'T' }, unresolve: { op: 'unresolve', threadId: 'T' }, edit: { op: 'edit', commentId: 'C', body: 'x', was }, delete: { op: 'delete', commentId: 'C', was },
    viewed: { op: 'viewed', path: 'a', viewed: true }, unviewed: { op: 'viewed', path: 'a', viewed: false }, submit: { op: 'submit', event: 'APPROVE', body: '' }, discard: { op: 'discard' }
  } satisfies Record<string, Mutation>
  const run = async (over: Partial<WriteContext>) => Object.fromEntries(await Promise.all(Object.entries(all).map(async ([k, m]) => [k, await sent(m, { before: { ids: new Set(), comment: was }, ...over })])))
  const draft = { id: 'R1', count: 1, mark: 'C1@t1' }
  const ok = { thread: 'sent', single: 'changed', reply: 'sent', resolve: 'sent', unresolve: 'sent', edit: 'sent', delete: 'sent', viewed: 'sent', unviewed: 'sent', submit: 'sent', discard: 'sent' }
  const shown = { pr: { ...pr, pending: draft }, pending: draft }
  assert.deepEqual(await run(shown), ok)
  // The PR got a new head.
  assert.deepEqual(new Set(Object.values(await run({ ...shown, expectedHead: 'c'.repeat(40) }))), new Set(['stale']))
  // The diff on screen is another commit's (a checkout behind or ahead), or of no known commit (an old review file).
  const ahead = { ...ok, thread: 'localAhead', single: 'localAhead', reply: 'localAhead', submit: 'localAhead', viewed: 'localAhead' }
  assert.deepEqual(await run({ ...shown, diff: { head: 'd'.repeat(40), baseSha: '' } }), ahead)
  assert.deepEqual(await run({ ...shown, diff: { baseSha: '' } }), ahead)
  // Its base moved: a retarget, or the base tip with the merge base.
  const based = { ...ok, thread: 'invalid', single: 'invalid', reply: 'invalid', submit: 'invalid' }
  assert.deepEqual(await run({ pr: { ...pr, baseRef: 'dev', pending: draft }, pending: draft, diff: { head: pr.headSha, baseSha: pr.baseSha, baseRef: 'main' } }), based)
  assert.deepEqual(await run({ ...shown, diff: { head: pr.headSha, baseSha: '', mergeBase: 'e'.repeat(40) } }), based)
  assert.deepEqual(await run({ ...shown, diff: { head: pr.headSha, baseSha: '', mergeBase: 'f'.repeat(40) } }), ok)
  // The draft review: submitted on the web, opened there, added to, or one comment edited or swapped for another.
  const lost = { ...ok, submit: 'changed', discard: 'changed' }
  assert.deepEqual(await run({ pr, pending: draft }), { ...lost, single: 'sent', reply: 'changed' })
  assert.deepEqual(await run({ pr: shown.pr, pending: null }), { ...lost, reply: 'changed' })
  assert.deepEqual(await run({ ...shown, pending: { id: 'R1', count: 2, mark: 'C1@t1' } }), lost)
  assert.deepEqual(await run({ ...shown, pending: { id: 'R1', count: 1, mark: 'C1@t0' } }), lost)
  // The comment: edited, submitted or deleted on the web.
  for (const comment of [{ body: 'newer', state: 'PENDING' }, { body: 'shown', state: 'SUBMITTED' }, null]) assert.deepEqual(await run({ ...shown, before: { ids: new Set(), comment } }), { ...ok, edit: 'changed', delete: 'changed' })
})

test('mutate refuses a stale snapshot before sending anything', async () => {
  const { exec, calls } = fake(() => http(200, { data: {} }))
  const e = await mutate(new GitHub(exec), ref, ctx({ expectedHead: 'c'.repeat(40) }), { op: 'reply', threadId: 'T1', body: 'hi' }).catch((x: GhError) => x)
  assert.equal((e as GhError).code, 'stale')
  assert.equal(calls.length, 0)
})

test('a new line comment starts the pending review at the snapshot head, then adds the thread with line/side anchors', async () => {
  const { exec, calls } = fake((c) =>
    c.query!.includes('addPullRequestReview(') ? http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_1' } } } }) : http(200, { data: { addPullRequestReviewThread: { thread: { id: 'T9' } } } })
  )
  const out = await mutate(new GitHub(exec), ref, ctx(), { op: 'thread', path: 'a.ts', body: 'b', anchor: { line: 12, side: 'RIGHT', startLine: 10, startSide: 'RIGHT' } })
  assert.deepEqual(out, { pendingId: 'PRR_1' })
  assert.deepEqual(calls[0].vars, { pr: 'PR_1', commit: pr.headSha })
  assert.deepEqual(calls[1].vars, { input: { pullRequestReviewId: 'PRR_1', path: 'a.ts', body: 'b', subjectType: 'LINE', line: 12, side: 'RIGHT', startLine: 10, startSide: 'RIGHT' } })
  assert.ok(!JSON.stringify(calls[1].vars).includes('position'))
  const file = fake(() => http(200, { data: {} }))
  await mutate(new GitHub(file.exec), ref, ctx({ pr: { ...pr, pending: { id: 'PRR_0', count: 1 } } }), { op: 'thread', path: 'a.ts', body: 'f' })
  assert.deepEqual(file.calls[0].vars, { input: { pullRequestReviewId: 'PRR_0', path: 'a.ts', body: 'f', subjectType: 'FILE' } }, 'a file comment; the pending review is reused')
})

test('a thread GitHub refuses deletes the pending review this call opened, only while it reads back empty', async () => {
  const { exec, calls } = fake((c) =>
    c.query!.includes('addPullRequestReview(') ? http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_1' } } } })
      : c.query!.includes('deletePullRequestReview(') ? http(200, { data: {} })
      : c.query!.includes('states: PENDING') ? http(200, { data: { viewer: { login: 'me' }, repository: { pullRequest: { id: 'PR_1', number: 7, url: pr.url, title: 't', state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: pr.baseSha, headRefOid: pr.headSha, headRefName: 'b', reviews: { nodes: [{ id: 'PRR_1', comments: { totalCount: 0 } }] } } } } })
      : http(422, { message: 'line not in diff' })
  )
  await assert.rejects(mutate(new GitHub(exec), ref, ctx(), { op: 'thread', path: 'a.ts', body: 'b', anchor: { line: 99, side: 'RIGHT' } }))
  assert.deepEqual(calls.at(-1)?.vars, { review: 'PRR_1' }, 'still empty: deleted')
  const unread = fake((c) =>
    c.query!.includes('addPullRequestReview(') ? http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_2' } } } })
      : c.query!.includes('deletePullRequestReview(') ? http(200, { data: {} })
      : c.query!.includes('states: PENDING') ? http(502, { message: 'Bad gateway' })
      : http(422, { message: 'line not in diff' })
  )
  await assert.rejects(mutate(new GitHub(unread.exec), ref, ctx(), { op: 'thread', path: 'a.ts', body: 'b', anchor: { line: 99, side: 'RIGHT' } }))
  assert.ok(!unread.calls.some((c) => c.query?.includes('deletePullRequestReview(')), 'unreadable: kept, it may hold drafts added on the web')
})

test('unknown outcome: read back once — done is done, not done says so, a failed read stays unknown; never resent', async () => {
  const m: Mutation = { op: 'reply', threadId: 'T1', body: 'hello' }
  const run = async (readBack: 'done' | 'not' | 'fail') => {
    let sends = 0
    const { exec } = fake((c) => {
      if (c.query?.startsWith('mutation')) return sends++, { code: 1, stderr: 'net/http: TLS handshake timeout' }
      if (readBack === 'fail') return { code: 1, stderr: 'still offline' }
      const comments = readBack === 'done' ? [comment('new', 'hello', 'me', '2020-01-01T00:00:00Z')] : [comment('old', 'hello', 'me', new Date().toISOString())]
      return http(200, { data: { repository: { pullRequest: { reviewThreads: { nodes: [threadNode('T1', comments)], pageInfo: { hasNextPage: false, endCursor: null } } } } } })
    })
    const r = await mutate(new GitHub(exec), ref, ctx({ before: { ids: new Set(['old']) } }), m).then((x) => x, (e: GhError) => e.code)
    return { r, sends }
  }
  assert.deepEqual(await run('done'), { r: { reconciled: true }, sends: 1 })
  assert.deepEqual(await run('not'), { r: 'notApplied', sends: 1 })
  assert.deepEqual(await run('fail'), { r: 'unknownOutcome', sends: 1 })
})

test('prMeta asks for the PR body only when told to, and keeps it only when there is one', async () => {
  const node = (body: string | null) => ({ data: { viewer: { login: 'me' }, repository: { pullRequest: { id: 'PR_1', number: 7, url: pr.url, title: 't', body, state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: pr.baseSha, headRefOid: pr.headSha, headRefName: 'b', reviews: { nodes: [] } } } } })
  const withBody = fake(() => http(200, node('Why: X')))
  assert.equal((await prMeta(new GitHub(withBody.exec), ref, { body: true })).body, 'Why: X')
  assert.ok(/\bbody\b/.test(withBody.calls[0].query!), 'body is in the query')
  assert.ok(!('body' in (await prMeta(new GitHub(fake(() => http(200, node(null))).exec), ref, { body: true }))), 'no body field when GitHub has none')
  // The draft review's mark moves with an edit of any of its comments, not only a new one.
  const drafts = node(null)
  Object.assign(drafts.data.repository.pullRequest.reviews, { nodes: [{ id: 'R', comments: { totalCount: 2, nodes: [{ id: 'C1', updatedAt: '2026-12-19T00:00:00Z' }, { id: 'C2', updatedAt: '2026-12-18T00:00:00Z' }] } }] })
  assert.deepEqual((await prMeta(new GitHub(fake(() => http(200, drafts)).exec), ref)).pending, { id: 'R', count: 2, mark: 'C2@2026-12-19T00:00:00Z' })
  const light = fake(() => http(200, node(null)))
  await prMeta(new GitHub(light.exec), ref)
  assert.ok(!/\bbody\b/.test(light.calls[0].query!), 'a write check does not fetch the body')
})

test('unknown submit: done only when that review now holds the event, not when it is merely gone', async () => {
  const pending = { ...pr, pending: { id: 'PRR_5', count: 2 } }
  const submit = async (node: unknown) => {
    const { exec } = fake((c) => (c.query!.startsWith('mutation') ? http(502, { message: 'Bad gateway' }) : http(200, { data: { node } })))
    return mutate(new GitHub(exec), ref, ctx({ pr: pending }), { op: 'submit', event: 'COMMENT', body: '' }).catch((e: GhError) => e.code)
  }
  assert.deepEqual(await submit({ state: 'COMMENTED' }), { reconciled: true })
  assert.equal(await submit(null), 'notApplied', 'deleted on the web meanwhile')
})

test('read before a write: the comments or reviews already there, and the comment as it is now (null when gone)', async () => {
  const { exec } = fake((c) =>
    c.path !== 'graphql' ? http(200, [{ id: 11, user: { login: 'me' }, submitted_at: '2026-12-18T00:00:00Z', body: '', state: 'COMMENTED', commit_id: 'x' }])
      : c.vars!.id === 'gone' ? http(200, { data: { node: null }, errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] })
      : c.vars!.id ? http(200, { data: { node: { body: 'now', state: 'PENDING' } } })
      : http(200, { data: { repository: { pullRequest: { reviewThreads: { nodes: [threadNode('T1', [comment('c1'), comment('c2')])], pageInfo: { hasNextPage: false, endCursor: null } } } } } })
  )
  const read = (m: Mutation) => readBefore(new GitHub(exec), ref, m)
  const was = { body: '', state: '' }
  assert.deepEqual([...(await read({ op: 'reply', threadId: 'T1', body: 'x' })).ids], ['c1', 'c2'])
  assert.deepEqual([...(await read({ op: 'submit', event: 'COMMENT', body: '' })).ids], ['11'])
  assert.deepEqual((await read({ op: 'edit', commentId: 'C', body: 'x', was })).comment, { body: 'now', state: 'PENDING' })
  assert.equal((await read({ op: 'delete', commentId: 'gone', was })).comment, null)
})

test('a lost line comment is not taken for the same text on another line', async () => {
  const { exec } = fake((c) =>
    c.query!.startsWith('mutation') ? { code: 1, stderr: 'net/http: TLS handshake timeout' } : http(200, { data: { repository: { pullRequest: { reviewThreads: { nodes: [threadNode('T1', [comment('c1', 'same', 'me', new Date().toISOString())])], pageInfo: { hasNextPage: false, endCursor: null } } } } } })
  )
  const m: Mutation = { op: 'thread', path: 'a.ts', body: 'same', anchor: { line: 5, side: 'RIGHT' } }
  assert.equal(((await mutate(new GitHub(exec), ref, ctx({ pr: { ...pr, pending: { id: 'PRR_1', count: 1 } } }), m).catch((e: GhError) => e)) as GhError).code, 'notApplied')
})

test('a PR by URL: REST patches, blobs rebuilt where the patch is missing, binary and capped marked', async () => {
  const { exec, calls } = fake((c) => {
    if (c.path === 'repos/o/r/pulls/7') return http(200, { title: 'T', body: 'B', html_url: 'https://github.com/o/r/pull/7', changed_files: 3005, head: { sha: 'a'.repeat(40) }, base: { sha: 'b'.repeat(40) } })
    if (c.path.includes('/files')) {
      const page = Number(/[?&]page=(\d+)/.exec(c.path)?.[1] ?? 1)
      const next: Record<string, string> = page < 30 ? { Link: `<https://api.github.com/repos/o/r/pulls/7/files?per_page=100&page=${page + 1}>; rel="next"` } : {}
      const files = page === 1 ? [
        { filename: 'a.ts', status: 'modified', additions: 2, deletions: 1, changes: 3, patch: '@@ -10,2 +10,2 @@ fn\n a\n-b\n+c\n\\ No newline at end of file\n@@ -40 +40,2 @@\n z\n+w' },
        { filename: 'big.ts', status: 'modified', additions: 1, deletions: 1, changes: 2 },
        { filename: 'img.png', status: 'added', additions: 0, deletions: 0, changes: 1 },
        { filename: 'new/name.ts', previous_filename: 'old/name.ts', status: 'renamed', additions: 0, deletions: 0, changes: 0 }
      ] : [{ filename: `f${page}.ts`, status: 'modified', additions: 0, deletions: 0, changes: 0 }]
      return http(200, files, next)
    }
    if (c.path === `repos/o/r/compare/${'b'.repeat(40)}...${'a'.repeat(40)}?per_page=1`) return http(200, { merge_base_commit: { sha: 'c'.repeat(40) } })
    if (c.path.startsWith('repos/o/r/contents/big.ts')) return http(200, c.path.endsWith('c'.repeat(40)) ? 'x\ny\n' : 'x\nY\n')
    if (c.path.startsWith('repos/o/r/contents/img.png')) return http(200, 'PNG\0\0')
    return http(404, { message: 'nope' })
  })
  const r = await buildRemoteReview(new GitHub(exec), ref)
  const by = (p: string) => r.files.find((f) => f.path === p)!
  // Real line numbers across hunks, past the no-newline marker.
  assert.deepEqual(by('a.ts').hunks!.map((x) => x.lines.map((l) => l.newNo ?? -l.oldNo!)), [[10, -11, 11], [40, 41]])
  assert.equal(by('big.ts').note, 'rebuilt')
  assert.deepEqual(by('big.ts').hunks![0].lines.filter((l) => l.type !== 'ctx').map((l) => l.text), ['y', 'Y'])
  assert.equal(by('img.png').note, 'binary')
  assert.equal(by('new/name.ts').note, 'renamed')
  assert.equal(by('new/name.ts').previousPath, 'old/name.ts')
  assert.equal(r.github!.filesCapped, 3005, 'the 3,000-file limit is shown, not hidden')
  assert.equal(calls.filter((c) => c.path.includes('/files')).length, 30)
  assert.ok(calls.some((c) => c.args.includes('Accept: application/vnd.github.raw')))
  const round = parseReview(serializeReview(r))
  assert.ok(round.ok, JSON.stringify(!round.ok && round.errors))
  assert.deepEqual(round.ok && round.review.github, r.github)
  // owner and repo go into `gh api` paths: a review file naming another path is not read.
  assert.equal(parseReview(serializeReview({ ...r, github: { ...r.github!, owner: '..', repo: 'x/../../user' } })).ok, false)
})

test('a base tip that moves the merge base while the file list is read reads the list again, at the new base', async () => {
  let reads = 0
  const { exec, calls } = fake((c) => {
    if (c.path === 'repos/o/r/pulls/7') return http(200, { title: 'T', body: null, html_url: 'https://github.com/o/r/pull/7', changed_files: 1, head: { sha: 'a'.repeat(40) }, base: { sha: (reads++ ? 'd' : 'b').repeat(40), ref: 'main' } })
    if (c.path.includes('/files')) return http(200, [{ filename: 'a.ts', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1,2 @@\n a\n+b' }])
    // The new base tip merged some of the head: another merge base, so another diff.
    return http(200, { merge_base_commit: { sha: (c.path.includes('b'.repeat(40)) ? 'c' : 'e').repeat(40) } })
  })
  const r = await buildRemoteReview(new GitHub(exec), ref)
  assert.equal(r.github!.baseSha, 'd'.repeat(40))
  assert.equal(r.github!.mergeBase, 'e'.repeat(40))
  assert.equal(calls.filter((c) => c.path.includes('/files')).length, 2)
})

test('the branch PR via gh pr view; none found is not an error', async () => {
  assert.deepEqual(await openPrOfBranch(async (args) => (assert.deepEqual(args, ['pr', 'list', '--head', 'fix/x', '--state', 'open', '--json', 'url,isCrossRepository,headRefOid', '--limit', '30']), { code: 0, stdout: '[{"url":"https://github.com/o/r/pull/10","isCrossRepository":true,"headRefOid":"f0"},{"url":"https://github.com/o/r/pull/9","isCrossRepository":false,"headRefOid":"a1"}]', stderr: '' }), 'fix/x'), { owner: 'o', repo: 'r', number: 9 })
  // A fork's PR from a branch of the same name is this workspace's only when it stands on that PR's head.
  const fork: Exec = async () => ({ code: 0, stdout: '[{"url":"https://github.com/o/r/pull/10","isCrossRepository":true,"headRefOid":"f0"}]', stderr: '' })
  assert.equal(await openPrOfBranch(fork, 'fix/x', 'a1'), undefined)
  assert.deepEqual(await openPrOfBranch(fork, 'fix/x', 'f0'), { owner: 'o', repo: 'r', number: 10 })
  // The person's own PR, from their fork: gh resolves the checked-out branch by its remote, commits ahead or not.
  const mine: Exec = async (args) => (args[1] === 'view' ? { code: 0, stdout: '{"url":"https://github.com/O/r/pull/10"}', stderr: '' } : fork(args))
  assert.equal((await openPrOfBranch(mine, 'fix/x', 'a1'))?.number, 10)
  const both: Exec = async () => ({ code: 0, stdout: '[{"url":"https://github.com/o/r/pull/12","isCrossRepository":false,"headRefOid":"c2"},{"url":"https://github.com/o/r/pull/10","isCrossRepository":true,"headRefOid":"f0"}]', stderr: '' })
  assert.equal((await openPrOfBranch(both, 'fix/x', 'f0'))?.number, 10)
  assert.equal((await openPrOfBranch(both, 'fix/x', 'a1'))?.number, 12)
  assert.equal(await openPrOfBranch(async () => ({ code: 0, stdout: '[]', stderr: '' }), 'main'), undefined)
  assert.equal(await openPrOfBranch(async () => ({ code: -1, stdout: '', stderr: '', missing: true }), 'main'), undefined)
  assert.deepEqual(await repoOf(async (args) => (assert.deepEqual(args, ['repo', 'view', '--json', 'owner,name']), { code: 0, stdout: '{"owner":{"login":"o"},"name":"r"}', stderr: '' })), { owner: 'o', repo: 'r' })
  assert.equal(await repoOf(async () => ({ code: 1, stdout: '', stderr: 'none of the git remotes point to a known GitHub host' })), undefined)
  assert.deepEqual(await branchPr(async () => ({ code: 0, stdout: '{"number":5,"url":"https://github.com/o/r/pull/5"}', stderr: '' })), { owner: 'o', repo: 'r', number: 5 })
  assert.equal(await branchPr(async () => ({ code: 1, stdout: '', stderr: 'no pull requests found for branch "x"' })), undefined)
  // A branch named 1234 is not PR #1234 (gh pr view would read it as the number).
  const gh: Exec = async (args) => ({ code: 0, stdout: args[1] === 'view' ? '{"url":"https://github.com/o/r/pull/1234"}' : '[]', stderr: '' })
  assert.equal(await branchPr(gh, '1234'), undefined)
  assert.deepEqual(await branchPr(gh, 1234), { owner: 'o', repo: 'r', number: 1234 })
  // A fork's PR from its own main is not this repo's main; an open one beats a newer closed one.
  const list = '[{"url":"https://github.com/o/r/pull/9","state":"OPEN","isCrossRepository":true},{"url":"https://github.com/o/r/pull/8","state":"CLOSED"},{"url":"https://github.com/o/r/pull/5","state":"OPEN"}]'
  assert.deepEqual(await branchPr(async () => ({ code: 0, stdout: list, stderr: '' }), 'main'), { owner: 'o', repo: 'r', number: 5 })
  assert.equal(((await branchPr(async () => ({ code: -1, stdout: '', stderr: '', missing: true })).catch((e: GhError) => e)) as GhError).code, 'noGh')
})

test('one write id is one write: asking again answers with its outcome, and a worker that never saw it sends nothing', async () => {
  const { mkdtempSync, readFileSync, writeFileSync } = await import('node:fs')
  const { chmod, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { githubRequests } = await import('./gh-worker')
  const bin = mkdtempSync(join(tmpdir(), 'fake-gh-'))
  const log = join(bin, 'sent')
  writeFileSync(log, '')
  const meta = { viewer: { login: 'me' }, repository: { pullRequest: { id: 'PR_1', number: 7, url: pr.url, title: 't', state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: pr.baseSha, headRefOid: pr.headSha, reviews: { nodes: [] }, reviewThreads: { nodes: [], pageInfo: {} }, files: { nodes: [], pageInfo: {} } } } }
  writeFileSync(join(bin, 'gh'), `#!${process.execPath}
const { query } = JSON.parse(require('fs').readFileSync(0, 'utf8'))
if (query.startsWith('mutation')) require('fs').appendFileSync(${JSON.stringify(log)}, 'x')
process.stdout.write('HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + JSON.stringify({ data: ${JSON.stringify(meta)} }))
`)
  await chmod(join(bin, 'gh'), 0o755)
  const path0 = process.env.PATH
  process.env.PATH = `${bin}:${path0}`
  try {
    const handlers: Record<string, (input: unknown) => Promise<{ key: string }>> = {}
    githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as never, {} as never)
    const { key } = await handlers['gh.load']!({ github: { ...ref, url: pr.url, headSha: pr.headSha, baseSha: pr.baseSha } })
    const write = (id: string, again?: true) => Promise.resolve().then(() => handlers['gh.mutate']!({ key, id, ...(again ? { again } : {}), expectedHead: pr.headSha, diff: { baseSha: '' }, pending: null, mutation: { op: 'resolve', threadId: 'T' } }))
    const lost = await write('never-seen', true).catch((e: Error) => codeOf(e.message))
    assert.equal(lost, 'gh.err.unknownOutcome')
    assert.equal(readFileSync(log, 'utf8'), '')
    assert.deepEqual(await Promise.all([write('w1'), write('w1', true)]), [{}, {}]) // while it runs
    assert.deepEqual(await write('w1', true), {}) // and after
    assert.equal(readFileSync(log, 'utf8'), 'x')
  } finally {
    process.env.PATH = path0
    await rm(bin, { recursive: true, force: true })
  }
})
