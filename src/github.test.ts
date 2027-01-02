// The gh adapter against recorded-shape fixtures: a fake `gh` that answers like `gh api --include`.
import { assert, test } from 'orca/testing'
import { mock } from 'node:test'
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GhError, GitHub, repoOf, buildRemoteReview, bytesAt, citedFileAt, diffTexts, fetchAvatar, fetchPicture, forgetPosts, listPosts, listThreads, listViewed, mutate, pictureFile, prMeta, type Exec, type Mutation, type Seen } from './github'
import { run } from './git'
import { codeOf } from './i18n'
import { countsOf, parseReview, serializeReview } from './format'
import type { PrMeta } from './gh-model'
import { pictureChange } from './screens'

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
test('remote citations skip an exact directory and resolve a unique file at the reviewed commit', async () => {
  const sha = 'a'.repeat(40)
  const repo = 'repos/o/r'
  const { exec } = fake(({ path }) => {
    if (path === `${repo}/git/commits/${sha}`) return http(200, { tree: { sha: 'b'.repeat(40) } })
    if (path === `${repo}/git/trees/${'b'.repeat(40)}?recursive=1`) return http(200, { truncated: false, tree: [{ path: 'src/cart.ts', type: 'blob' }] })
    if (path === `${repo}/contents/src/cart.ts?ref=${sha}`) return http(200, 'reviewed cart')
    if (path === `${repo}/contents/cart.ts?ref=${sha}`) return http(200, { type: 'dir', entries: [] })
    return { stdout: http(404, { message: 'Not Found' }) }
  })
  assert.deepEqual(await citedFileAt(new GitHub(exec), ref, 'cart.ts', sha, true), { path: 'src/cart.ts', text: 'reviewed cart' })
  await assert.rejects(citedFileAt(new GitHub(exec), ref, 'cart.ts', sha, false), /git\.notFile.*cart\.ts/)
})

test('a shortened remote citation names every match, also of a list GitHub cut off, and says when there is none', async () => {
  const read = (paths: string[], truncated = false) => citedFileAt(new GitHub(fake(({ path }) =>
    path.includes('/git/commits/') ? http(200, { tree: { sha: 'b'.repeat(40) } })
      : path.includes('/git/trees/') ? http(200, { truncated, tree: [{ path: 'docs/cart.md', type: 'tree' }, ...paths.map((path) => ({ path, type: 'blob' }))] })
      : { stdout: http(404, { message: 'Not Found' }) }).exec), ref, 'cart.md', 'a'.repeat(40), true)
  assert.deepEqual(await read(['a/cart.md', 'b/cart.md', 'b/smart-cart.md']), { path: 'cart.md', text: '', matches: ['a/cart.md', 'b/cart.md'] })
  assert.deepEqual(await read(['a/cart.md'], true), { path: 'cart.md', text: '', matches: ['a/cart.md'], partial: true })
  assert.deepEqual(await read([], true), { path: 'cart.md', text: '', matches: [], partial: true })
  await assert.rejects(read(['a/other.md']), /cited\.none\{"path":"cart\.md"\}/)
})

const comment = (id: string, body = id, author = 'me', createdAt = '2026-12-18T00:00:00Z') => ({ id, body, createdAt, url: `https://github.com/o/r/pull/7#${id}`, state: 'SUBMITTED', viewerCanUpdate: true, viewerCanDelete: true, diffHunk: '@@ -1 +1 @@', author: { login: author } })
const threadNode = (id: string, comments: unknown[], hasNext = false, extra = {}) => ({ id, path: 'a.ts', subjectType: 'LINE', line: 2, startLine: null, diffSide: 'RIGHT', startDiffSide: null, originalLine: 2, originalStartLine: null, isResolved: false, isOutdated: false, viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: false, comments: { nodes: comments, pageInfo: { hasNextPage: hasNext, endCursor: hasNext ? `${id}-c1` : null } }, ...extra })
const pr: PrMeta = { id: 'PR_1', owner: 'o', repo: 'r', number: 7, url: 'https://github.com/o/r/pull/7', title: 't', state: 'OPEN', isDraft: true, reviewDecision: null, baseSha: 'b'.repeat(40), headSha: 'a'.repeat(40), viewer: 'me' }
const reviewList = (nodes: unknown[], viewer?: string) => http(200, { data: { ...(viewer ? { viewer: { login: viewer } } : {}), repository: { pullRequest: { reviews: { nodes, pageInfo: { hasNextPage: false, endCursor: null } } } } } })
const threadList = (nodes: unknown[]) => http(200, { data: { repository: { pullRequest: { reviewThreads: { nodes, pageInfo: { hasNextPage: false, endCursor: null } } } } } })
/** A draft comment from its short name here, `id@updatedAt` (`=body`); after a `#`, the review's own body. */
const draftNode = (name: string) => ({ id: name.split('@')[0], updatedAt: name.split(/[@=]/)[1], body: name.split('=')[1] ?? '' })
const prNow = (p: PrMeta, comment?: unknown, thread?: unknown) => http(200, { data: { viewer: { login: p.viewer }, ...(comment ? { comment } : {}), ...(thread ? { thread } : {}), repository: { pullRequest: { id: p.id, number: 7, url: p.url, title: 't', state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: p.baseSha, baseRefName: p.baseRef, headRefOid: p.headSha, headRefName: 'b', reviews: { nodes: p.pending ? [{ id: p.pending.id, body: p.pending.mark?.split('#')[1] ?? '', commit: p.pending.commit ? { oid: p.pending.commit } : null, comments: { totalCount: p.pending.count, nodes: p.pending.mark?.split('#')[0] ? [draftNode(p.pending.mark.split('#')[0]!)] : [] } }] : [] } } } } })

test('a superseded branch choice prevents opening a pending review for a new comment', async () => {
  const { exec, calls } = fake((c) => c.query?.includes('reviewThreads') ? threadList([]) : prNow(pr))
  const gh = new GitHub((args, stdin, write) => {
    if (write) throw new GhError('changed', 'the branch PR choice')
    return exec(args, stdin)
  })
  const send = () => mutate(gh, ref, { viewer: pr.viewer, expectedHead: pr.headSha, diff: { head: pr.headSha, baseSha: pr.baseSha }, pending: null }, { op: 'thread', path: 'a.ts', body: 'review note' })
  await assert.rejects(send, /gh.err.changed/)
  assert.deepEqual(calls.filter((c) => c.query?.startsWith('mutation')), [])
})
/** Sends `m` while GitHub is as `at` says (one list read changes it to `at.then`), from a screen that shows it so but
 *  for `seen`. `route` answers from the first write on; `calls` holds those, `reads` what was read before. */
type At = { pr?: PrMeta; then?: PrMeta; comment?: { body: string; state: string } | null; threads?: unknown[]; reviews?: unknown[]; mergeBase?: string; /** The account a read after the write is made under. */ viewer?: string }
async function write(m: Mutation, at: At = {}, seen: Partial<Seen> = {}, route: Parameters<typeof fake>[0] = () => http(422, { message: 'refused' })) {
  let now = at.pr ?? pr
  const [calls, reads]: Call[][] = [[], []]
  // A read after the write answers with the account gh runs as then (`at.viewer`), as GitHub does when asked.
  const asAccount = (out: ReturnType<Parameters<typeof fake>[0]>) => {
    if (typeof out !== 'string') return out
    const i = out.lastIndexOf('\n') + 1
    const json = JSON.parse(out.slice(i)) as { data?: { viewer?: { login: string } } }
    if (json?.data) json.data.viewer = { login: at.viewer ?? json.data.viewer?.login ?? pr.viewer }
    return out.slice(0, i) + JSON.stringify(json)
  }
  const { exec } = fake((c) => {
    if (calls.length || c.query?.startsWith('mutation')) return calls.push(c), c.query?.startsWith('query') ? asAccount(route(c)) : route(c)
    reads.push(c)
    // Edit and delete read their comment in the same query; a deleted one fails all of it.
    if (c.query?.includes('states: PENDING')) return c.vars?.cid && !at.comment ? http(200, { data: null, errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] }) : prNow(now, c.vars?.cid ? at.comment : undefined, c.vars?.tid && at.threads?.find((t) => (t as { id: string }).id === c.vars!.tid))
    now = at.then ?? now
    if (c.path.includes('/compare/')) return http(200, { merge_base_commit: { sha: at.mergeBase } })
    if (c.query?.includes('states: [COMMENTED')) return reviewList(at.reviews ?? [])
    if (c.query?.includes('reviewThreads')) return threadList(at.threads ?? [])
    return http(200, at.comment ? { data: { node: at.comment } } : { data: { node: null }, errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] })
  })
  const shown = at.pr ?? pr
  // The screen's draft is one it read itself, so its mark is the real one.
  const read = async (p?: PrMeta['pending'] | null) => (p?.mark ? { ...p, mark: (await prMeta(new GitHub(fake(() => prNow({ ...pr, pending: p })).exec), ref)).pending!.mark } : (p ?? null))
  const out = await mutate(new GitHub(exec), ref, { expectedHead: shown.headSha, diff: { head: shown.headSha, baseSha: shown.baseSha }, viewer: shown.viewer, ...seen, pending: await read(seen.pending === undefined ? shown.pending : seen.pending) } as Seen, m).catch((e: GhError) => e.code)
  return { out, calls, reads }
}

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

test('general comments and review texts: every page, deleted authors, bots and hidden ones; a review without words is left out', async () => {
  const post = (id: string, more: Record<string, unknown> = {}) => ({ id, body: `text ${id}`, url: `https://github.com/o/r/pull/7#${id}`, createdAt: '2026-12-18T00:00:00Z', isMinimized: false, minimizedReason: null, author: { __typename: 'User', login: 'ann', avatarUrl: '' }, ...more })
  const list = (name: string, nodes: unknown[], next?: string) => http(200, { data: { repository: { pullRequest: { [name]: { nodes, pageInfo: { hasNextPage: !!next, endCursor: next ?? null } } } } } })
  const { exec } = fake((c) => {
    if (c.query!.includes('reviews(')) return list('reviews', [post('r1', { submittedAt: '2026-12-19T00:00:00Z', state: 'CHANGES_REQUESTED' }), post('r2', { submittedAt: '2026-12-19T00:00:00Z', state: 'APPROVED', body: ' \n' })])
    return c.vars!.after ? list('comments', [post('c2', { author: null }), post('c3', { author: { __typename: 'Bot', login: 'ci', avatarUrl: '' }, isMinimized: true, minimizedReason: 'OUTDATED' })]) : list('comments', [post('c1')], 'p1')
  })
  const { posts, failed } = await listPosts(new GitHub(exec), ref)
  assert.deepEqual(posts.map((p) => [p.id, p.author, p.createdAt, p.review, !!p.bot, p.hidden]), [
    ['c1', 'ann', '2026-12-18T00:00:00Z', undefined, false, undefined],
    ['c2', undefined, '2026-12-18T00:00:00Z', undefined, false, undefined],
    ['c3', 'ci', '2026-12-18T00:00:00Z', undefined, true, 'OUTDATED'],
    ['r1', 'ann', '2026-12-19T00:00:00Z', 'CHANGES_REQUESTED', false, undefined]
  ])
  assert.equal(failed, undefined)
})

test('general comments that cannot be read are told, and the review texts still come', async () => {
  const { exec, calls } = fake((c) =>
    c.query!.includes('reviews(')
      ? http(200, { data: { repository: { pullRequest: { reviews: { nodes: [{ id: 'r1', body: 'looks fine', url: '', submittedAt: '2026-12-19T00:00:00Z', state: 'APPROVED', isMinimized: false, author: null }], pageInfo: { hasNextPage: false } } } } } })
      : http(200, { errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }))
  const { posts, failed } = await listPosts(new GitHub(exec, async () => assert.fail('the threads would wait too')), ref)
  assert.deepEqual(posts.map((p) => p.id), ['r1'])
  assert.deepEqual(Object.keys(failed!), ['comments'])
  assert.equal(codeOf(failed!.comments!), 'gh.err.rateLimited')
  assert.equal(calls.length, 2)
})

test('a slow read of the comments is joined, but never shown once the PR has changed or a newer read is in', async () => {
  // Each request for the general comments waits for its own answer; the reviews are empty.
  const asked: ((ids: string[]) => void)[] = []
  const page = (name: string, ids: string[]) => http(200, { data: { viewer: { login: 'me' }, repository: { pullRequest: { [name]: { nodes: ids.map((id) => ({ id, body: id, url: '', createdAt: '2026-12-18T00:00:00Z', author: null })), pageInfo: { hasNextPage: false } } } } } })
  const gh = new GitHub(async (_args, stdin) => ({ code: 0, stderr: '', stdout: JSON.parse(stdin!).query.includes('reviews(') ? page('reviews', []) : page('comments', await new Promise<string[]>((answer) => asked.push(answer))) }))
  const settle = () => new Promise((r) => setImmediate(r))
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const read = (updatedAt: string) => listPosts(gh, ref, 'me', Promise.resolve(), updatedAt).then(({ posts, failed }) => failed ? 'slow' : posts.map((p) => p.id))
    const late = async (pending: Promise<unknown>) => { await settle(); mock.timers.tick(3_000); return pending }
    // Joined while it runs, and taken once when it is done.
    assert.equal(await late(read('1')), 'slow')
    assert.equal(await late(read('1')), 'slow')
    asked[0]!(['old'])
    await settle()
    assert.deepEqual(await read('1'), ['old'])
    // A slow read, a write from here that GitHub has not counted yet, a reload.
    assert.equal(await late(read('1')), 'slow')
    forgetPosts(ref)
    asked[1]!(['old'])
    const after = read('1')
    await settle()
    asked[2]!(['old', 'mine'])
    assert.deepEqual(await after, ['old', 'mine'])
    // Three overlapping reads, a comment on github.com after the first: the first one's end changes nothing.
    assert.equal(await late(read('2')), 'slow')
    const second = read('3')
    const third = read('3')
    await settle()
    asked[4]!(['old', 'mine', 'new'])
    assert.deepEqual([await second, await third], [['old', 'mine', 'new'], ['old', 'mine', 'new']])
    asked[3]!(['old', 'mine'])
    await settle()
    const fourth = read('3')
    await settle()
    asked[5]!(['old', 'mine', 'new'])
    assert.deepEqual(await fourth, ['old', 'mine', 'new'])
  } finally {
    mock.timers.reset()
  }
})

const PNG = '\x89PNG\r\n\x1a\n'
/** A picture's first bytes, then `A` up to `size`. */
const imageBytes = (start: string, size: number) => Uint8Array.from({ length: size }, (_, i) => i < start.length ? start.charCodeAt(i) : 65)

test('what a closed page still reads ends before its next request', async () => {
  const closed = new AbortController()
  const { exec, calls } = fake(() => (closed.abort(), http(200, { data: { repository: { object: { file: { mode: 0o100644, type: 'blob' } } } } })))
  await assert.rejects(bytesAt({ gh: { gh: new GitHub(exec), pr: { owner: 'o', repo: 'app', number: 3 } } }, 'a.css', 'a'.repeat(40), 1000, true, closed.signal), /abort/i)
  assert.equal(calls.length, 1)
})

test('a page that is closed already starts no program for a file of the checkout', async () => {
  let started = 0
  const count = () => void started++
  subscribe('child_process', count)
  try {
    for (const ref of ['a'.repeat(40), 'main...feature']) await assert.rejects(bytesAt({ cwd: tmpdir() }, 'a.css', ref, 1000, true, AbortSignal.abort()), /abort/i)
    assert.equal(started, 0)
    await assert.rejects(bytesAt({ cwd: tmpdir() }, 'a.css', 'a'.repeat(40), 1000, true))
    assert.equal(started, 1)
  } finally {
    unsubscribe('child_process', count)
  }
})

test('a picture file is read at its commit: from the checkout as bytes, else from GitHub, up to 5 MiB', async () => {
  const pr = { owner: 'o', repo: 'app', number: 3 }, [base, head] = ['b'.repeat(40), 'a'.repeat(40)]
  const bytes = imageBytes(PNG + '\xff\0\x80', 60)
  const text = btoa(String.fromCharCode(...bytes))
  const shown = { data: `data:image/png;base64,${text}` }
  const { exec, calls } = fake(({ path }) => {
    if (path.includes('/compare/')) return http(200, { merge_base_commit: { sha: 'c'.repeat(40) } })
    if (path.includes('/git/blobs/')) return http(200, { content: text })
    const size = path.includes('big') ? 2_000_000 : path.includes('huge') ? 5 * 1024 * 1024 + 1 : bytes.length
    return http(200, { type: 'file', size, sha: 'd1', ...(size > 1_000_000 ? { encoding: 'none', content: '' } : { encoding: 'base64', content: text.replace(/(.{60})/g, '$1\n') }) })
  })
  const gh = { gh: new GitHub(exec), pr }
  assert.deepEqual(await pictureFile({ gh }, 'ui/a b.png', head), shown)
  assert.deepEqual(await pictureFile({ gh }, 'big.png', head), shown, 'over 1 MiB: from its blob')
  assert.equal(await pictureFile({ gh }, 'huge.png', head), null)
  assert.deepEqual(await pictureFile({ gh }, 'a.png', `${base}...${head}`), shown)
  assert.deepEqual(calls.map((c) => c.path), [
    `repos/o/app/contents/ui/a%20b.png?ref=${head}`, `repos/o/app/contents/big.png?ref=${head}`, 'repos/o/app/git/blobs/d1', `repos/o/app/contents/huge.png?ref=${head}`,
    `repos/o/app/compare/${base}...${head}?per_page=1`, `repos/o/app/contents/a.png?ref=${'c'.repeat(40)}`
  ])

  const cwd = await mkdtemp(join(tmpdir(), 'verdict-picture-'))
  try {
    await writeFile(join(cwd, 'a.png'), bytes as unknown as string)
    await writeFile(join(cwd, 'huge.png'), imageBytes(PNG, 5 * 1024 * 1024 + 1) as unknown as string)
    for (const args of [['init', '-q'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x']]) await run(cwd, args)
    calls.length = 0
    assert.deepEqual([await pictureFile({ cwd, gh }, 'a.png', 'HEAD'), await pictureFile({ cwd, gh }, 'huge.png', 'HEAD'), calls.length], [shown, null, 0], 'the checkout has them')
    assert.deepEqual(await pictureFile({ cwd, gh }, 'a.png', head), shown, 'a commit it does not have comes from GitHub')
    await assert.rejects(pictureFile({ cwd }, 'none.png', 'HEAD'))
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
})

test('an attached picture is read only from its own signed GitHub address, by its content, up to 5 MiB', async () => {
  const asset = '0b7f3c52-1111-4222-8333-944445555666'
  const good = `https://private-user-images.githubusercontent.com/1/2-${asset}.png?jwt=a&amp;b=c`
  const read = async (src: string, answer: () => Response | Promise<Response> = () => new Response(imageBytes(PNG, 9)), id = asset) => {
    const asked: [string, RequestInit][] = []
    const { exec, calls } = fake(() => http(200, { data: { node: { bodyHTML: `<p><a href="https://example.com"><img alt="x" src="${src}"></a></p>` } } }))
    const got = await fetchPicture(new GitHub(exec), 'IC_1', id, async (url, init) => (asked.push([url, init]), answer()))
    return { got, asked, calls }
  }
  const { got, asked, calls } = await read(good)
  assert.deepEqual(got, { data: 'data:image/png;base64,iVBORw0KGgpB' })
  assert.deepEqual(calls[0]!.vars, { id: 'IC_1' })
  const [[url, init]] = asked as [[string, RequestInit]]
  assert.equal(url, `https://private-user-images.githubusercontent.com/1/2-${asset}.png?jwt=a&b=c`)
  assert.deepEqual([init.redirect, init.headers], ['error', undefined], 'no redirect is followed and no token is sent')

  for (const bad of [good.replace('https:', 'http:'), good.replace('.com/', '.com.evil.example/'), good.replace('private-user-images.', ''), good.replace('.com/', '.com:8443/'),
    good.replace('https://', 'https://me:pw@'), good.replace(asset, 'other').replace('b=c', asset), `https://evil.example/${asset}.png`, `/${asset}.png`])
    assert.deepEqual(await read(bad).then((x) => [x.got, x.asked.length]), [undefined, 0], bad)
  assert.equal((await read(good, undefined, '../' + asset)).calls.length, 0, 'an id that is not one asks nothing')

  const type = async (start: string) => (await read(good, () => new Response(imageBytes(start, 40), { headers: { 'content-type': 'image/png' } }))).got
  assert.match((await type('\xff\xd8\xff'))!.data, /^data:image\/jpeg;/)
  assert.match((await type('RIFF1234WEBPVP8 '))!.data, /^data:image\/webp;/)
  assert.deepEqual([(await type('GIF89a'))!.moves, (await type('RIFF1234WEBPVP8X____ANIM'))!.moves, (await type(PNG + '____acTL'))!.moves, (await type('RIFF1234WEBPVP8 '))!.moves], [true, true, true, undefined])
  for (const other of ['<svg xmlns="http://www.w3.org/2000/svg">', '\0\0\0 ftypmp42', '<html>']) assert.equal(await type(other), null, other)

  const MiB = 1024 * 1024
  assert.equal((await read(good, () => new Response(imageBytes(PNG, 5 * MiB)))).got?.data.length, 6_990_530)
  let sent = 0
  let stopped = false
  const endless = new ReadableStream<Uint8Array>({ pull: (c) => (sent++, c.enqueue(imageBytes(PNG, MiB))), cancel: () => void (stopped = true) })
  assert.equal((await read(good, () => new Response(endless))).got, null)
  assert.ok(stopped && sent <= 8, `reading stops over the limit: ${sent} MiB`)
  assert.equal((await read(good, () => new Response(imageBytes(PNG, 9), { status: 404 }))).got, undefined)
  assert.equal((await read(good, () => Promise.reject(new TypeError('redirect')))).got, undefined)
})

test('comments carry the author avatar URL; the worker reads only GitHub avatar images as data URIs', async () => {
  const gh = new GitHub(fake((c) => http(200, { data: { repository: { pullRequest: { reviewThreads: { nodes: [threadNode('T1', [{ ...comment('c1'), author: { login: 'me', avatarUrl: 'https://avatars.githubusercontent.com/u/1?s=40&v=4' } }])], pageInfo: { hasNextPage: false } } } } } })).exec)
  const [t] = await listThreads(gh, { owner: 'o', repo: 'r', number: 7 })
  assert.equal(t.comments[0].avatarUrl, 'https://avatars.githubusercontent.com/u/1?s=40&v=4')
  const seen: string[] = []
  const png = (type = 'image/png', status = 200, size = 9) => async (u: string) => (seen.push(u), new Response(imageBytes(PNG, size), { status, headers: { 'content-type': type } }))
  assert.equal(await fetchAvatar('https://avatars.githubusercontent.com/u/1?s=40&v=4', png()), 'data:image/png;base64,iVBORw0KGgpB')
  assert.equal(await fetchAvatar('https://evil.example/u/1', png()), undefined, 'another host is never fetched')
  assert.equal(await fetchAvatar('http://avatars.githubusercontent.com/u/1', png()), undefined, 'https only')
  assert.equal(await fetchAvatar('not a url', png()), undefined)
  assert.equal(seen.length, 1)
  assert.equal(await fetchAvatar('https://avatars.githubusercontent.com/u/1', async () => new Response('<html>', { headers: { 'content-type': 'image/png' } })), undefined, 'images only')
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
  const sent = async (m: Mutation, at: At, seen: Partial<Seen>) => {
    const { out, calls } = await write(m, at, seen)
    return calls.length ? 'sent' : out
  }
  const was = { body: 'shown', state: 'PENDING' }
  const all = {
    thread: { op: 'thread', path: 'a', body: 'x' }, single: { op: 'single', path: 'a', body: 'x', anchor: { line: 1, side: 'RIGHT' } }, reply: { op: 'reply', threadId: 'T', body: 'x' },
    resolve: { op: 'resolve', threadId: 'T' }, unresolve: { op: 'unresolve', threadId: 'T' }, edit: { op: 'edit', commentId: 'C', body: 'x', was }, delete: { op: 'delete', commentId: 'C', was },
    viewed: { op: 'viewed', path: 'a', viewed: true }, unviewed: { op: 'viewed', path: 'a', viewed: false }, submit: { op: 'submit', event: 'APPROVE', body: '' }, discard: { op: 'discard' }
  } satisfies Record<string, Mutation>
  const run = async (at: At, seen: Partial<Seen> = {}) => Object.fromEntries(await Promise.all(Object.entries(all).map(async ([k, m]) => [k, await sent(m, { comment: was, ...at }, seen)])))
  const draft = { id: 'R1', count: 1, mark: 'C1@t1', commit: pr.headSha }
  const ok = { thread: 'sent', single: 'changed', reply: 'sent', resolve: 'sent', unresolve: 'sent', edit: 'sent', delete: 'sent', viewed: 'sent', unviewed: 'sent', submit: 'sent', discard: 'sent' }
  const shown = { pr: { ...pr, pending: draft } }
  assert.deepEqual(await run(shown), ok)
  // The PR got a new head.
  assert.deepEqual(new Set(Object.values(await run(shown, { expectedHead: 'c'.repeat(40) }))), new Set(['stale']))
  // The diff on screen is another commit's (a checkout behind or ahead), or of no known commit (an old review file).
  const ahead = { ...ok, thread: 'localAhead', single: 'localAhead', reply: 'localAhead', submit: 'localAhead', viewed: 'localAhead' }
  assert.deepEqual(await run(shown, { diff: { head: 'd'.repeat(40), baseSha: '' } }), ahead)
  assert.deepEqual(await run(shown, { diff: { baseSha: '' } }), ahead)
  // Its base moved: a retarget, or the base tip with the merge base.
  const based = { ...ok, thread: 'invalid', single: 'invalid', reply: 'invalid', submit: 'invalid', viewed: 'invalid' }
  assert.deepEqual(await run({ pr: { ...pr, baseRef: 'dev', pending: draft } }, { diff: { head: pr.headSha, baseSha: pr.baseSha, baseRef: 'main' } }), based)
  assert.deepEqual(await run({ ...shown, mergeBase: 'f'.repeat(40) }, { diff: { head: pr.headSha, baseSha: '', mergeBase: 'e'.repeat(40) } }), based)
  assert.deepEqual(await run({ ...shown, mergeBase: 'f'.repeat(40) }, { diff: { head: pr.headSha, baseSha: '', mergeBase: 'f'.repeat(40) } }), ok)
  // A moved base tip with no merge base kept (its read failed at the build): nothing says the diff held.
  assert.deepEqual(await run({ pr: { ...pr, baseSha: 'e'.repeat(40), pending: draft } }, { diff: { head: pr.headSha, baseSha: pr.baseSha } }), based)
  // gh now writes as another account than the one the PR was read with.
  assert.deepEqual(new Set(Object.values(await run(shown, { viewer: 'other' }))), new Set(['account']))
  // The draft review was started on an older commit: a new thread would sit on its lines, a submit would be for it.
  const old = { ...draft, commit: 'c'.repeat(40) }
  assert.deepEqual(await run({ pr: { ...pr, pending: old } }, { pending: old }), { ...ok, thread: 'oldDraft', reply: 'oldDraft', submit: 'oldDraft' })
  // GitHub does not say which commit the draft is on: nothing joins or submits it; discarding it stays allowed.
  // Over 100 draft comments: one read sees only the newest 100, so submit and discard are left to GitHub.
  const big = { ...draft, count: 101 }
  assert.deepEqual(await run({ pr: { ...pr, pending: big } }, { pending: big }), { ...ok, submit: 'draftLarge', discard: 'draftLarge' })
  const unsure = { ...draft, commit: undefined }
  assert.deepEqual(await run({ pr: { ...pr, pending: unsure } }, { pending: unsure }), { ...ok, thread: 'draftCommit', reply: 'draftCommit', submit: 'draftCommit' })
  // The draft review: submitted on the web, opened there, added to, or one comment edited or swapped for another.
  const lost = { ...ok, submit: 'changed', discard: 'changed' }
  assert.deepEqual(await run({ pr }, { pending: draft }), { ...lost, single: 'sent', thread: 'changed', reply: 'changed' })
  assert.deepEqual(await run(shown, { pending: null }), { ...lost, thread: 'changed', reply: 'changed' })
  assert.deepEqual(await run(shown, { pending: { id: 'R1', count: 2, mark: 'C1@t1', commit: pr.headSha } }), lost)
  assert.deepEqual(await run(shown, { pending: { id: 'R1', count: 1, mark: 'C1@t0', commit: pr.headSha } }), lost)
  // Edited twice in one second: the same time, other words.
  assert.deepEqual(await run({ pr: { ...pr, pending: { ...draft, mark: 'C1@t1=b' } } }, { pending: { ...draft, mark: 'C1@t1=a' } }), lost)
  // Only the review's own summary edited, with a comment in it or none.
  for (const at of ['C1@t1', '']) assert.deepEqual(await run({ pr: { ...pr, pending: { ...draft, mark: `${at}#newer` } } }, { pending: { ...draft, mark: `${at}#shown` } }), lost)
  assert.deepEqual(await run({ pr: { ...pr, pending: { ...draft, mark: '#written since' } } }, { pending: { ...draft, mark: undefined } }), lost)
  // The comment: edited, submitted or deleted on the web.
  for (const comment of [{ body: 'newer', state: 'PENDING' }, { body: 'shown', state: 'SUBMITTED' }, null]) assert.deepEqual(await run({ ...shown, comment }), { ...ok, edit: 'changed', delete: 'changed' })
})

// A list of many pages takes seconds; what changes on GitHub meanwhile counts too.
test('a change on GitHub while the lists or the merge base are read refuses the write', async () => {
  const draft = { id: 'R1', count: 1, mark: 'C1@t1', commit: pr.headSha }
  const pushed = { ...pr, headSha: 'c'.repeat(40) }
  const single: Mutation = { op: 'single', path: 'a', body: 'x', anchor: { line: 1, side: 'RIGHT' } }
  const submit: Mutation = { op: 'submit', event: 'APPROVE', body: '' }
  const during = async (m: Mutation, at: At, seen?: Partial<Seen>) => {
    const { out, calls } = await write(m, at, seen)
    return calls.length ? 'sent' : out
  }
  assert.equal(await during(single, { then: pushed }), 'stale')
  assert.equal(await during(single, { then: { ...pr, viewer: 'other' } }), 'account', 'gh auth switch while the threads were read')
  assert.equal(await during(single, { then: { ...pr, pending: draft } }), 'changed', 'a draft it would be left out of was opened')
  assert.equal(await during(submit, { then: { ...pr, pending: draft } }), 'changed', 'a draft opened on the web')
  // Edit and delete read the comment, the account and the head in one query, the last read before the write.
  const edit: Mutation = { op: 'edit', commentId: 'C', body: 'x', was: { body: 'b', state: 'PENDING' } }
  assert.deepEqual((await write(edit, { comment: { body: 'b', state: 'PENDING' } })).reads.map((c) => (c.query?.includes('states: PENDING') ? `pr${c.vars?.cid ? '+comment' : ''}` : 'other')), ['pr+comment'])
  // With a draft open the only slow read is the merge base.
  const on = { diff: { head: pr.headSha, baseSha: '', mergeBase: 'f'.repeat(40) } }
  assert.equal(await during(submit, { pr: { ...pr, pending: draft }, then: { ...pr, pending: { ...draft, count: 2 } }, mergeBase: 'f'.repeat(40) }, on), 'changed')
  // No list is read that the write does not use.
  assert.deepEqual((await write(submit, { pr: { ...pr, pending: draft } })).reads.map((c) => c.path), ['graphql'])
})

test('a new line comment starts the pending review at the snapshot head with the thread in it, in one write; a file comment opens the review first', async () => {
  const mine = { ...comment('C9', 'b'), state: 'PENDING' }
  // Another thread was added meanwhile: this one is told by the review's own comment.
  const { out, calls, reads } = await write({ op: 'thread', path: 'a.ts', body: 'b', anchor: { line: 12, side: 'RIGHT', startLine: 10, startSide: 'RIGHT' } }, {}, {}, () =>
    http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_1', comments: { nodes: [{ id: 'C9' }] }, pullRequest: { reviewThreads: { nodes: [threadNode('T9', [mine]), threadNode('T10', [comment('C10')])] } } } } } }))
  // The thread is checked again after the draft it opened: another draft there (opened on the web meanwhile) is not ours.
  const other = await write({ op: 'thread', path: 'a.ts', body: 'b' }, {}, {}, (c) =>
    c.query!.includes('addPullRequestReview(') ? http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_1' } } } })
      : c.query!.includes('states: PENDING') ? prNow({ ...pr, pending: { id: 'PRR_W', count: 1, commit: pr.headSha } })
      : c.query!.startsWith('mutation') ? http(200, { data: {} })
      : threadList([])
  )
  assert.equal(other.out, 'changed')
  assert.deepEqual(other.calls.filter((c) => c.query?.startsWith('mutation')).map((c) => /add\w+|delete\w+/.exec(c.query!)![0]), ['addPullRequestReview'], 'nothing added to it, and it is not deleted')
  assert.deepEqual(reads.map((c) => c.query!.includes('states: PENDING')), [true], 'the PR is all it reads first')
  assert.deepEqual(calls.map((c) => c.vars), [{ pr: 'PR_1', commit: pr.headSha, threads: [{ path: 'a.ts', body: 'b', line: 12, side: 'RIGHT', startLine: 10, startSide: 'RIGHT' }] }], 'no event: it stays pending')
  // The answer is the thread as the next full read gives it.
  const [read] = await listThreads(new GitHub(fake(() => threadList([threadNode('T9', [mine])])).exec), ref)
  assert.deepEqual(out, { pendingId: 'PRR_1', saved: read })
  const file = await write({ op: 'thread', path: 'a.ts', body: 'f' }, { pr: { ...pr, pending: { id: 'PRR_0', count: 1, commit: pr.headSha } } }, {}, () => http(200, { data: {} }))
  assert.deepEqual(file.calls[0].vars, { input: { pullRequestReviewId: 'PRR_0', path: 'a.ts', body: 'f', subjectType: 'FILE' } }, 'a file comment; the pending review is reused')
})

test('a thread GitHub refuses deletes the pending review this call opened, only while it reads back empty', async () => {
  const off: Mutation = { op: 'thread', path: 'a.ts', body: 'b' }
  const { out, calls } = await write(off, {}, {}, (c) =>
    c.query!.includes('addPullRequestReview(') ? http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_1' } } } })
      : c.query!.includes('deletePullRequestReview(') ? http(200, { data: {} })
      : c.query!.includes('states: PENDING') ? prNow({ ...pr, pending: { id: 'PRR_1', count: 0, commit: pr.headSha } })
      : http(422, { message: 'file not in diff' })
  )
  assert.equal(out, 'invalid')
  assert.deepEqual(calls.at(-1)?.vars, { review: 'PRR_1' }, 'still empty: deleted')
  const unread = await write(off, {}, {}, (c) =>
    c.query!.includes('addPullRequestReview(') ? http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_2' } } } })
      : c.query!.includes('deletePullRequestReview(') ? http(200, { data: {} })
      : c.query!.includes('states: PENDING') ? http(502, { message: 'Bad gateway' })
      : http(422, { message: 'file not in diff' })
  )
  assert.equal(unread.out, 'network')
  assert.ok(!unread.calls.some((c) => c.query?.includes('deletePullRequestReview(')), 'unreadable: kept, it may hold drafts added on the web')
})

test('a refused thread still deletes the verified empty review this request opened', async () => {
  let opened = false
  const { exec, calls } = fake((c) => {
    if (c.query?.includes('addPullRequestReview(')) {
      opened = true
      return http(200, { data: { addPullRequestReview: { pullRequestReview: { id: 'PRR_1' } } } })
    }
    if (c.query?.includes('deletePullRequestReview(')) return http(200, { data: {} })
    if (c.query?.includes('reviewThreads')) return threadList([])
    return prNow(opened ? { ...pr, pending: { id: 'PRR_1', count: 0, commit: pr.headSha } } : pr)
  })
  const gh = new GitHub((args, stdin, guardWrite) => {
    if (guardWrite && opened) throw new GhError('changed', 'the branch PR choice')
    return exec(args, stdin)
  })
  await assert.rejects(mutate(gh, ref, { viewer: pr.viewer, expectedHead: pr.headSha, diff: { head: pr.headSha, baseSha: pr.baseSha }, pending: null }, { op: 'thread', path: 'a.ts', body: 'review note' }), /gh.err.changed/)
  assert.deepEqual(calls.filter((c) => c.query?.includes('deletePullRequestReview(')).map((c) => c.vars), [{ review: 'PRR_1' }])
})

test('unknown outcome: read back once — found is done, not found or a failed read stays unknown; never resent', async () => {
  const review = (id: number) => ({ id: `R${id}`, author: { login: 'me' }, body: 'hello', state: 'APPROVED', commit: { oid: pr.headSha } })
  const run = async (m: Mutation, readBack: 'done' | 'not' | 'fail') => {
    // The same words were there before: an earlier reply, an earlier identical approval.
    const [old, sent] = [comment('old', 'hello'), comment('new', 'hello', 'me', '2020-01-01T00:00:00Z')]
    const { out, calls } = await write(m, { threads: [threadNode('T1', [old])], reviews: [review(1)] }, {}, (c) => {
      if (c.query?.startsWith('mutation')) return { code: 1, stderr: 'net/http: TLS handshake timeout' }
      if (readBack === 'fail') return { code: 1, stderr: 'still offline' }
      const done = readBack === 'done'
      return c.query?.includes('states: [COMMENTED') ? reviewList(done ? [review(1), review(2)] : [review(1)]) : threadList([threadNode('T1', done ? [old, sent] : [old])])
    })
    return { out, sends: calls.filter((c) => c.query?.startsWith('mutation')).length }
  }
  for (const m of [{ op: 'reply', threadId: 'T1', body: 'hello' }, { op: 'submit', event: 'APPROVE', body: 'hello' }] satisfies Mutation[]) {
    assert.deepEqual(await run(m, 'done'), { out: { reconciled: true }, sends: 1 })
    assert.deepEqual(await run(m, 'not'), { out: 'unknownOutcome', sends: 1 })
    assert.deepEqual(await run(m, 'fail'), { out: 'unknownOutcome', sends: 1 })
  }
})

test('a lost submit of a new review is judged only under the account that sent it', async () => {
  const review = { id: 'R2', author: { login: 'me' }, body: 'hello', state: 'APPROVED', commit: { oid: pr.headSha } }
  const submit: Mutation = { op: 'submit', event: 'APPROVE', body: 'hello' }
  const lost = (answer: string) => write(submit, {}, {}, (c) => (c.query!.startsWith('mutation') ? { code: 1, stderr: 'net/http: TLS handshake timeout' } : answer)).then((r) => r.out)
  assert.deepEqual(await lost(reviewList([review])), { reconciled: true })
  // gh runs as another account by the second page of the reviews: what it shows says nothing of what this one sent.
  const at: At = {}
  const pages: unknown[] = []
  const { out } = await write(submit, at, {}, (c) => {
    if (c.query!.startsWith('mutation')) return { code: 1, stderr: 'net/http: TLS handshake timeout' }
    pages.push(c.vars!.after ?? null)
    if (c.vars!.after) at.viewer = 'other'
    return http(200, { data: { repository: { pullRequest: { reviews: { nodes: c.vars!.after ? [review] : [], pageInfo: { hasNextPage: !c.vars!.after, endCursor: 'p2' } } } } } })
  })
  assert.deepEqual([out, pages], ['unknownOutcome', [null, 'p2']])
})

test('prMeta asks for the PR body only when told to, and keeps it only when there is one', async () => {
  const node = (body: string | null) => ({ data: { viewer: { login: 'me' }, repository: { pullRequest: { id: 'PR_1', number: 7, url: pr.url, title: 't', body, state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: pr.baseSha, headRefOid: pr.headSha, headRefName: 'b', reviews: { nodes: [] as { id: string; comments: { nodes: { updatedAt: string }[] } }[] } } } } })
  const withBody = fake(() => http(200, node('Why: X')))
  assert.equal((await prMeta(new GitHub(withBody.exec), ref, { body: true })).body, 'Why: X')
  assert.ok(/ title body /.test(withBody.calls[0].query!), 'body is in the query')
  assert.ok(!('body' in (await prMeta(new GitHub(fake(() => http(200, node(null))).exec), ref, { body: true }))), 'no body field when GitHub has none')
  // The draft review's mark moves with an edit of any of its comments, not only a new one.
  const drafts = node(null)
  Object.assign(drafts.data.repository.pullRequest.reviews, { nodes: [{ id: 'R', comments: { totalCount: 2, nodes: [{ id: 'C1', updatedAt: '2026-12-19T00:00:00Z' }, { id: 'C2', updatedAt: '2026-12-18T00:00:00Z' }] } }] })
  const pendingOf = async (f = fake(() => http(200, drafts))) => (await prMeta(new GitHub(f.exec), ref)).pending!
  const was = await pendingOf()
  assert.deepEqual([was.id, was.count], ['R', 2])
  drafts.data.repository.pullRequest.reviews.nodes[0]!.comments.nodes[0]!.updatedAt = '2026-12-20T00:00:00Z'
  assert.notEqual((await pendingOf()).mark, was.mark)
  // Past 100 drafts the older ones count too, and the PR itself is read last.
  const many = (updatedAt: string) => {
    const page = (ids: string[], at: string, before: string | null) => ({ totalCount: 101, nodes: ids.map((id) => ({ id, updatedAt: at })), pageInfo: { hasPreviousPage: !!before, startCursor: before } })
    Object.assign(drafts.data.repository.pullRequest.reviews, { nodes: [{ id: 'R', comments: page(['C2', 'C101'], '2026-12-18T00:00:00Z', 'cur2') }] })
    return fake((c) => http(200, c.vars!.before === 'cur2' ? { data: { viewer: drafts.data.viewer, node: { comments: page(['C1'], updatedAt, null) } } } : drafts))
  }
  const paged = many('2026-12-20T00:00:00Z')
  const all = await pendingOf(paged)
  assert.deepEqual([all.id, all.count], ['R', 101])
  assert.notEqual((await pendingOf(many('2026-12-21T00:00:00Z'))).mark, all.mark)
  assert.deepEqual(paged.calls.map((c) => c.vars!.before ?? 'pr'), ['pr', 'cur2', 'pr'])
  const light = fake(() => http(200, node(null)))
  await prMeta(new GitHub(light.exec), ref)
  assert.ok(!/ title body /.test(light.calls[0].query!), 'a write check does not fetch the body')
})

test('a lost submit is confirmed by its event and summary, including an empty summary', async () => {
  const pending = { ...pr, pending: { id: 'PRR_5', count: 2, commit: pr.headSha } }
  const here = { repository: { pullRequest: { id: 'PR_1' } } }
  for (const before of [pending, pr]) {
    const submit = async (body: string, published: string | null) => {
      const review = { id: 'R2', author: { login: pr.viewer }, body: published, state: 'COMMENTED', commit: { oid: pr.headSha } }
      return (await write({ op: 'submit', event: 'COMMENT', body }, { pr: before }, {}, (c) => c.query!.startsWith('mutation')
        ? http(502, { message: 'Bad gateway' })
        : before.pending ? http(200, { data: { ...here, node: review } }) : reviewList([review]))).out
    }
    assert.equal(await submit('my summary', 'another summary'), 'unknownOutcome')
    assert.equal(await submit('', 'another summary'), 'unknownOutcome')
    assert.deepEqual(await submit(' First\r\n\r\nSecond  ', 'First\n\nSecond'), { reconciled: true })
    assert.deepEqual(await submit('', ''), { reconciled: true })
    assert.deepEqual(await submit('', null), { reconciled: true })
  }
  const withText = { ...pending, pending: { ...pending.pending, mark: '#kept' } }
  for (const [body, published, out] of [['', 'kept', { reconciled: true }], ['', '', { reconciled: true }], ['', 'another', 'unknownOutcome'], ['mine', 'kept', 'unknownOutcome']] as const)
    assert.deepEqual((await write({ op: 'submit', event: 'COMMENT', body }, { pr: withText }, {}, (c) => c.query!.startsWith('mutation')
      ? http(502, { message: 'Bad gateway' }) : http(200, { data: { ...here, node: { state: 'COMMENTED', body: published } } }))).out, out)
  for (const data of [{ ...here, node: null }, { repository: { pullRequest: null }, node: null }, { ...here, node: { state: 'COMMENTED' } }]) {
    const { out } = await write({ op: 'submit', event: 'COMMENT', body: '' }, { pr: pending }, {}, (c) => c.query!.startsWith('mutation')
      ? http(502, { message: 'Bad gateway' }) : http(200, { data }))
    assert.equal(out, 'unknownOutcome')
  }
})

test('a lost discard is done only when one answer shows the same account, the PR and no such review', async () => {
  const gone = { type: 'NOT_FOUND', path: ['node'], message: 'Could not resolve to a node' }
  const discard = async (data: object | null, errors?: unknown[], viewer?: string) => {
    let reads = 0
    const { out } = await write({ op: 'discard' }, { pr: { ...pr, pending: { id: 'PRR_5', count: 1, commit: pr.headSha } }, viewer }, {}, (c) => (c.query!.startsWith('mutation') ? http(502, { message: 'Bad gateway' }) : (reads++, http(200, { data, ...(errors ? { errors } : {}) }))))
    assert.equal(reads, 1)
    return out
  }
  const here = { repository: { pullRequest: { id: 'PR_1' } } }
  assert.deepEqual(await discard({ ...here, node: null }), { reconciled: true })
  // GitHub answers a review that is gone with an error beside the rest.
  assert.deepEqual(await discard({ ...here, node: null }, [gone]), { reconciled: true })
  // Not found by another account, by one that cannot see the PR, or with nothing that shows the account: not known.
  assert.equal(await discard({ ...here, node: null }, [gone], 'someone-else'), 'unknownOutcome')
  assert.equal(await discard({ repository: { pullRequest: null }, node: null }, [gone]), 'unknownOutcome')
  assert.equal(await discard({ repository: null, node: null }, [gone]), 'unknownOutcome')
  assert.equal(await discard(null, [gone]), 'unknownOutcome')
  // The review itself must be told gone: not missing from the answer, nor beside another error, nor an error about something else.
  for (const [data, errors] of [[here, [gone]], [here, undefined], [{ ...here, node: null }, [gone, { type: 'FORBIDDEN', path: ['node'], message: 'no' }]], [{ ...here, node: null }, [gone, { type: 'NOT_FOUND', path: ['repository'], message: 'no' }]], [{ ...here, node: null }, [{ type: 'NOT_FOUND', message: 'no' }]], [{ ...here, node: {} }, undefined]] as const)
    assert.equal(await discard(data, errors as unknown[] | undefined), 'unknownOutcome', JSON.stringify([data, errors]))
  // Published on the web: not a discard. Still a draft: not done.
  assert.equal(await discard({ ...here, node: { state: 'COMMENTED' } }), 'changed')
  assert.equal(await discard({ ...here, node: { state: 'PENDING' } }), 'unknownOutcome')
})

test('a lost line comment is not taken for the same text on another line', async () => {
  const m: Mutation = { op: 'thread', path: 'a.ts', body: 'same', anchor: { line: 5, side: 'RIGHT' } }
  const { out } = await write(m, { pr: { ...pr, pending: { id: 'PRR_1', count: 1, commit: pr.headSha } } }, {}, (c) =>
    c.query!.startsWith('mutation') ? { code: 1, stderr: 'net/http: TLS handshake timeout' } : threadList([threadNode('T1', [comment('c1', 'same')])])
  )
  assert.equal(out, 'unknownOutcome')
})

test('a lost first comment is found only in a pending review, on its own line: never taken for the same words sent before', async () => {
  const m: Mutation = { op: 'thread', path: 'a.ts', body: 'same', anchor: { line: 2, side: 'RIGHT' } }
  const there = (state: string) => write(m, {}, {}, (c) => c.query!.startsWith('mutation') ? { code: 1, stderr: 'net/http: TLS handshake timeout' } : threadList([threadNode('T1', [{ ...comment('c1', 'same'), state }])]))
  const sends = (calls: Call[]) => calls.filter((c) => c.query?.startsWith('mutation')).length
  const [done, old] = [await there('PENDING'), await there('SUBMITTED')]
  assert.deepEqual([done.out, sends(done.calls)], [{ reconciled: true }, 1])
  assert.deepEqual([old.out, sends(old.calls)], ['unknownOutcome', 1])
  // In a review already open, its own comments with the same words are not this one.
  const draft = { id: 'PRR_1', count: 1, commit: pr.headSha, mark: 'c1@t1=same' }
  const next = await write(m, { pr: { ...pr, pending: draft } }, {}, (c) => c.query!.startsWith('mutation') ? { code: 1, stderr: 'net/http: TLS handshake timeout' } : threadList([threadNode('T1', [{ ...comment('c1', 'same'), state: 'PENDING' }])]))
  assert.equal(next.out, 'unknownOutcome')
  // That review was submitted in another tab before the read back: the comment is there, and must not be called unsent.
  const submitted = await write(m, { pr: { ...pr, pending: draft } }, {}, (c) => c.query!.startsWith('mutation') ? { code: 1, stderr: 'net/http: TLS handshake timeout' } : threadList([threadNode('T1', [comment('c2', 'same')])]))
  assert.equal(submitted.out, 'unknownOutcome')
})

test('a reply reads only its own thread before it is sent, and answers with the comment as the next read has it', async () => {
  const reply: Mutation = { op: 'reply', threadId: 'T1', body: 'hello' }
  const { out, calls, reads } = await write(reply, {}, {}, () => http(200, { data: { addPullRequestReviewThreadReply: { comment: comment('C2', 'hello') } } }))
  assert.deepEqual(reads.map((c) => [c.vars?.tid, c.query!.includes('reviewThreads')]), [['T1', false]])
  assert.equal(calls.length, 1)
  const [read] = await listThreads(new GitHub(fake(() => threadList([threadNode('T1', [comment('C2', 'hello')])])).exec), ref)
  assert.deepEqual(out, { saved: { id: 'T1', comments: read!.comments } })
  const state = { id: 'T1', isResolved: true, viewerCanResolve: false, viewerCanUnresolve: true }
  assert.deepEqual((await write({ op: 'resolve', threadId: 'T1' }, {}, {}, () => http(200, { data: { resolveReviewThread: { thread: state } } }))).out, { saved: state })
})

test('a thread of over 100 comments is read to its start before a reply, and the PR after it', async () => {
  const calls: unknown[] = []
  const { exec } = fake((c) => {
    if (c.query!.startsWith('mutation')) return { code: 1, stderr: 'net/http: TLS handshake timeout' }
    if (c.query!.includes('reviewThreads')) return http(200, { data: { viewer: { login: 'me' }, ...JSON.parse(threadList([threadNode('T1', [comment('c1', 'hello'), comment('c200')])]).split('\n').at(-1)!).data } })
    calls.push(c.vars!.id ? c.vars!.after : 'pr')
    if (c.vars!.id) return http(200, { data: { viewer: { login: 'me' }, node: { comments: c.vars!.after ? { nodes: [{ id: 'c200' }], pageInfo: { hasNextPage: false } } : { nodes: [{ id: 'c1' }], pageInfo: { hasNextPage: true, endCursor: 'p2' } } } } })
    return prNow(pr, undefined, { comments: { nodes: [{ id: 'c200' }], pageInfo: { hasPreviousPage: true } } })
  })
  // The person's own words are in the thread's first page: an earlier reply, not this one.
  await assert.rejects(mutate(new GitHub(exec), ref, { viewer: 'me', expectedHead: pr.headSha, diff: { head: pr.headSha, baseSha: pr.baseSha }, pending: null }, { op: 'reply', threadId: 'T1', body: 'hello' }), /gh.err.unknownOutcome/)
  assert.deepEqual(calls, ['pr', null, 'p2', 'pr'])
})

test('an answer that names nothing saved, without an error, is no proof: GitHub is read back before the words are let go', async () => {
  const open = { ...pr, pending: { id: 'PRR_1', count: 0, commit: pr.headSha } }
  const line: Mutation = { op: 'thread', path: 'a.ts', body: 'mine', anchor: { line: 2, side: 'RIGHT' } }
  const edit: Mutation = { op: 'edit', commentId: 'C1', body: 'mine', was: { body: 'old', state: 'SUBMITTED' } }
  const submit: Mutation = { op: 'submit', event: 'COMMENT', body: 'mine' }
  const none = { pullRequestReview: null }, empty = { pullRequestReview: { id: 'PRR_1', comments: { nodes: [] }, pullRequest: { reviewThreads: { nodes: [] } } } }
  const cases: [string, Mutation, object, At?][] = [
    ['line comment', line, { addPullRequestReviewThread: { thread: null } }, { pr: open }],
    ['thread without its comment', line, { addPullRequestReviewThread: { thread: { ...threadNode('T1', []) } } }, { pr: open }],
    ['first line comment', line, { addPullRequestReview: none }],
    ['first line comment left out of its review', line, { addPullRequestReview: empty }],
    ['file comment of a review just opened', { op: 'thread', path: 'a.ts', body: 'mine' }, { addPullRequestReview: { pullRequestReview: { id: 'PRR_1' } }, addPullRequestReviewThread: { thread: null } }],
    ['first file comment', { op: 'thread', path: 'a.ts', body: 'mine' }, { addPullRequestReview: none }],
    ['single comment', { ...line, op: 'single' } as Mutation, { addPullRequestReview: none }],
    ['reply', { op: 'reply', threadId: 'T1', body: 'mine' }, { addPullRequestReviewThreadReply: { comment: null } }],
    ['edit', edit, { updatePullRequestReviewComment: { pullRequestReviewComment: null } }, { comment: edit.was }],
    ['submit', submit, { addPullRequestReview: none }],
    ['submit of a draft', submit, { submitPullRequestReview: none }, { pr: open }],
    ['no payload', { op: 'reply', threadId: 'T1', body: 'mine' }, { addPullRequestReviewThreadReply: null }]
  ]
  for (const [name, m, data, at] of cases) {
    const { out, calls } = await write(m, at, {}, (c) => c.query!.startsWith('mutation') ? http(200, { data: Object.fromEntries(Object.entries(data).filter(([field]) => c.query!.includes(`${field}(`))) })
      : c.query!.includes('states: PENDING') ? prNow(/left out|just opened/.test(name) ? open : pr)
      : c.query!.includes('states: [COMMENTED') ? reviewList([])
      : c.query!.includes('node(id: $id)') ? http(200, { data: { repository: { pullRequest: { id: 'PR_1' } }, node: { state: 'PENDING' } } })
      : threadList([threadNode('T1', [comment('C1', 'old')])]))
    assert.equal(out, 'unknownOutcome', name)
    // Never deleted: the read back can be behind, and the review may hold words by now.
    assert.ok(!calls.some((c) => c.query!.includes('deletePullRequestReview(')), name)
  }
  const there = await write({ op: 'reply', threadId: 'T1', body: 'mine' }, {}, {}, (c) => c.query!.startsWith('mutation') ? http(200, { data: { addPullRequestReviewThreadReply: { comment: null } } }) : threadList([threadNode('T1', [comment('C2', 'mine')])]))
  assert.deepEqual(there.out, { reconciled: true })
})

test('a write whose answer GitHub could not finish is read back, not called failed: sent again it would be there twice', async () => {
  const reply: Mutation = { op: 'reply', threadId: 'T1', body: 'hello' }
  const answered = (path: unknown[], there = [comment('C2', 'hello')]) => write(reply, {}, {}, (c) => c.query!.startsWith('mutation')
    ? http(200, { data: { addPullRequestReviewThreadReply: null }, errors: [{ message: 'Something went wrong', path }] })
    : threadList([threadNode('T1', there)])).then((r) => r.out)
  assert.deepEqual(await answered(['addPullRequestReviewThreadReply', 'comment', 'author']), { reconciled: true })
  assert.equal(await answered(['addPullRequestReviewThreadReply', 'comment', 'author'], []), 'unknownOutcome', 'the read back can be behind the write')
  assert.equal(await answered(['addPullRequestReviewThreadReply']), 'graphql', 'the write itself was refused')
})

test('an error that names neither a field nor a kind says nothing of the write: every write is read back, never called refused', async () => {
  const draft = { pr: { ...pr, pending: { id: 'PRR_1', count: 1, commit: pr.headSha } } }
  const was = { body: 'old', state: 'SUBMITTED' as const }
  const line: Mutation = { op: 'thread', path: 'a.ts', body: 'mine', anchor: { line: 2, side: 'RIGHT' } }
  const general = [{ message: 'Something went wrong while executing your query.' }]
  const run = async (m: Mutation, at: At, errors: object[]) => {
    const { out, calls } = await write(m, at, {}, (c) => c.query!.startsWith('mutation') ? http(200, { data: null, errors }) : { code: 1, stderr: 'offline' })
    return [out, calls.filter((c) => c.query!.startsWith('mutation')).length, calls.length > 1]
  }
  const cases: [string, Mutation, At?][] = [
    ['line comment', line], ['line comment in a draft', line, draft], ['file comment in a draft', { op: 'thread', path: 'a.ts', body: 'mine' }, draft],
    ['single', { ...line, op: 'single' } as Mutation], ['reply', { op: 'reply', threadId: 'T1', body: 'mine' }],
    ['resolve', { op: 'resolve', threadId: 'T1' }], ['unresolve', { op: 'unresolve', threadId: 'T1' }],
    ['edit', { op: 'edit', commentId: 'C1', body: 'mine', was }, { comment: was }], ['delete', { op: 'delete', commentId: 'C1', was }, { comment: was }],
    ['viewed', { op: 'viewed', path: 'a.ts', viewed: true }], ['submit', { op: 'submit', event: 'COMMENT', body: 'mine' }],
    ['submit of a draft', { op: 'submit', event: 'COMMENT', body: 'mine' }, draft], ['discard', { op: 'discard' }, draft]
  ]
  for (const [name, m, at] of cases) assert.deepEqual(await run(m, at ?? {}, general), ['unknownOutcome', 1, true], name)
  // A new file comment's review comes first: with that one unclear, nothing is added to it and nothing deleted.
  assert.deepEqual((await run({ op: 'thread', path: 'a.ts', body: 'mine' }, {}, general)).slice(0, 2), ['unknownOutcome', 1])
  // Refused for sure: said as it is, with nothing read back.
  const reply: Mutation = { op: 'reply', threadId: 'T1', body: 'mine' }
  for (const [error, code] of [
    [{ type: 'UNPROCESSABLE', message: 'no' }, 'graphql'], [{ type: 'FORBIDDEN', message: 'no' }, 'forbidden'], [{ type: 'RATE_LIMITED', message: 'no' }, 'rateLimited'],
    [{ message: 'Resource protected by organization SAML enforcement.' }, 'sso']
  ] as const) assert.deepEqual(await run(reply, {}, [error]), [code, 1, false], code)
  // The reply GitHub saved is found, so it is not there to be sent again.
  const saved = await write(reply, {}, {}, (c) => c.query!.startsWith('mutation') ? http(200, { data: null, errors: general }) : threadList([threadNode('T1', [comment('C2', 'mine')])]))
  assert.deepEqual(saved.out, { reconciled: true })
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
  assert.equal(by('f2.ts').note, 'missing', 'a file GitHub gave no lines for says so')
  assert.equal(r.github!.filesCapped, 3005, 'the 3,000-file limit is shown, not hidden')
  assert.equal(calls.filter((c) => c.path.includes('/files')).length, 30)
  assert.ok(calls.some((c) => c.args.includes('Accept: application/vnd.github.raw')))
  const round = parseReview(serializeReview(r))
  assert.ok(round.ok, JSON.stringify(!round.ok && round.errors))
  assert.deepEqual(round.ok && round.review.github, r.github)
  // owner and repo go into `gh api` paths: a review file naming another path is not read.
  assert.equal(parseReview(serializeReview({ ...r, github: { ...r.github!, owner: '..', repo: 'x/../../user' } })).ok, false)
})

test('files without a patch are read six at a time, and pictures not at all: many of them take no place of a code file', async () => {
  let [now, most] = [0, 0]
  const read: string[] = []
  const picture = (i: number) => ({ filename: `shot-${i}.png`, status: 'modified', additions: 0, deletions: 0, changes: 0 })
  const code = (i: number) => ({ filename: `code-${i}.ts`, status: 'modified', additions: 1, deletions: 1, changes: 2 })
  const { exec } = fake((c) => {
    if (c.path === 'repos/o/r/pulls/7') return http(200, { title: 'T', body: null, html_url: 'https://github.com/o/r/pull/7', changed_files: 77, head: { sha: 'a'.repeat(40) }, base: { sha: 'b'.repeat(40) } })
    if (c.path.includes('/files')) return http(200, [...Array.from({ length: 70 }, (_, i) => picture(i)), ...Array.from({ length: 7 }, (_, i) => code(i))])
    if (c.path.includes('/compare/')) return http(200, { merge_base_commit: { sha: 'c'.repeat(40) } })
    read.push(/contents\/(.*)\?/.exec(c.path)![1]!)
    return http(200, c.path.endsWith('c'.repeat(40)) ? 'x\n' : 'y\n')
  })
  const r = await buildRemoteReview(new GitHub(async (...args) => {
    const contents = args[0].at(-1)!.includes('/contents/')
    if (contents) most = Math.max(most, ++now)
    await new Promise((go) => setTimeout(go, 5))
    try {
      return await exec(...args)
    } finally {
      if (contents) now--
    }
  }), ref)
  assert.deepEqual([...new Set(r.files.map((f) => f.note))], ['binary', 'rebuilt'])
  assert.deepEqual([r.files.length, r.files[70]!.path, r.files[76]!.path], [77, 'code-0.ts', 'code-6.ts'])
  assert.deepEqual([[...new Set(read)].length, read.length, most], [7, 14, 12])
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

test('a PR too big for one review file still opens: its biggest files without their lines, marked missing', async () => {
  const patch = (lines: number) => `@@ -0,0 +1,${lines} @@\n${Array.from({ length: lines }, () => `+${'x'.repeat(1000)}`).join('\n')}`
  const files = [['big.ts', 5000], ['small.ts', 3], ['mid.ts', 3000]] as const
  const { exec } = fake((c) => {
    if (c.path === 'repos/o/r/pulls/7') return http(200, { title: 'T', body: null, html_url: 'https://github.com/o/r/pull/7', changed_files: 3, head: { sha: 'a'.repeat(40) }, base: { sha: 'b'.repeat(40), ref: 'main' } })
    if (c.path.includes('/files')) return http(200, files.map(([filename, n]) => ({ filename, status: 'added', additions: n, deletions: 0, changes: n, patch: patch(n) })))
    return http(200, { merge_base_commit: { sha: 'c'.repeat(40) } })
  })
  const r = await buildRemoteReview(new GitHub(exec), ref)
  assert.deepEqual(r.files.map((f) => [f.path, f.note, f.hunks!.length]), [['big.ts', 'missing', 0], ['small.ts', undefined, 1], ['mid.ts', undefined, 1]])
  const text = serializeReview(r)
  assert.ok(text.length < 8 * 1024 * 1024 && parseReview(text).ok)
})

test('the size of a new PR review is counted whole, as it is written: lines are left out only past 7 MiB, so findings have room, and long paths left without lines count too', async () => {
  const sha = (c: string) => c.repeat(40)
  const build = async (files: { path: string; chars: number }[]) => {
    const { exec } = fake((c) => {
      if (c.path === 'repos/o/r/pulls/7') return http(200, { title: 'T', body: null, html_url: 'https://github.com/o/r/pull/7', changed_files: files.length, head: { sha: sha('a') }, base: { sha: sha('b'), ref: 'main' } })
      if (c.path.includes('/files')) return http(200, files.map((f) => ({ filename: f.path, status: 'modified', additions: 1, deletions: 0, changes: 1, patch: `@@ -0,0 +1 @@\n+${'x'.repeat(f.chars)}` })))
      return http(200, { merge_base_commit: { sha: sha('c') } })
    })
    const r = await buildRemoteReview(new GitHub(exec), ref)
    return { size: new TextEncoder().encode(serializeReview(r)).length, cut: r.files.filter((f) => f.note === 'missing').length }
  }
  const many = (last: number) => Array.from({ length: 2000 }, (_, i) => ({ path: `f${i}.ts`, chars: i === 1999 ? last : 3300 }))
  const some = await build(many(1))
  assert.equal(some.cut, 0)
  assert.deepEqual(await build(many(1 + 7_340_032 - some.size)), { size: 7_340_032, cut: 0 })
  const over = await build(many(2 + 7_340_032 - some.size))
  assert.ok(over.cut > 0 && over.size < 7_340_032, JSON.stringify(over))
  const long = await build(Array.from({ length: 2800 }, (_, i) => ({ path: `${'d'.repeat(900)}/${i}.ts`, chars: 9000 })))
  assert.ok(long.cut > 0 && long.size <= 8_388_608, JSON.stringify(long))
})

test("the repo of a bare PR number is the one gh resolves here; none is not an error", async () => {
  assert.deepEqual(await repoOf(async (args) => (assert.deepEqual(args, ['repo', 'view', '--json', 'owner,name']), { code: 0, stdout: '{"owner":{"login":"o"},"name":"r"}', stderr: '' })), { owner: 'o', repo: 'r' })
  assert.equal(await repoOf(async () => ({ code: 1, stdout: '', stderr: 'none of the git remotes point to a known GitHub host' })), undefined)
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
    const handlers: Record<string, (input: unknown, at?: unknown) => Promise<{ key: string }>> = {}
    let lostFile = false
    githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as never, { tabWs: async () => { if (lostFile) throw new Error('no file') } } as never)
    const { key } = await handlers['gh.load']!({ github: { ...ref, url: pr.url, headSha: pr.headSha, baseSha: pr.baseSha } }, { panel: { id: 'tab' } })
    const write = (id: string, again?: true) => Promise.resolve().then(() => handlers['gh.mutate']!({ key, id, ...(again ? { again } : {}), expectedHead: pr.headSha, diff: { baseSha: '' }, pending: null, viewer: 'me', mutation: { op: 'resolve', threadId: 'T' } }, { panel: { id: 'tab' } }))
    const lost = await write('never-seen', true).catch((e: Error) => codeOf(e.message))
    assert.equal(lost, 'gh.err.unknownOutcome')
    assert.equal(readFileSync(log, 'utf8'), '')
    assert.deepEqual(await Promise.all([write('w1'), write('w1', true)]), [{}, {}]) // while it runs
    assert.deepEqual(await write('w1', true), {}) // and after
    assert.equal(readFileSync(log, 'utf8'), 'x')
    // The tab lost its file since it loaded the PR: nothing new is written, and the sent write still tells its outcome.
    lostFile = true
    await assert.rejects(write('w2'), /no file/)
    assert.deepEqual(await write('w1', true), {})
    assert.equal(readFileSync(log, 'utf8'), 'x')
  } finally {
    process.env.PATH = path0
    await rm(bin, { recursive: true, force: true })
  }
})

test('two texts git calls binary are no empty diff: rebuilding that file fails, so the file is shown as missing', async () => {
  await assert.rejects(diffTexts('a\0b\n', 'a\0c\n'), /no text diff/)
  assert.deepEqual(await diffTexts('same\n', 'same\n'), [])
})

test('line counts are said only where GitHub’s list or the pictures it gave prove them', async () => {
  const [base, head] = ['b'.repeat(40), 'a'.repeat(40)]
  const png = (end: string) => ({ type: 'file', encoding: 'base64', size: 9, sha: 's', content: btoa(`\x89PNG\r\n\x1a\n${end}`) })
  const { exec, calls } = fake(({ path }) => {
    if (path === 'repos/o/r/pulls/7') return http(200, { title: 'T', body: '', html_url: 'https://github.com/o/r/pull/7', changed_files: 5, head: { sha: head }, base: { sha: base, ref: 'main' } })
    if (path.startsWith('repos/o/r/pulls/7/files')) return http(200, [
      { filename: 'new.png', previous_filename: 'old.png', status: 'renamed', additions: 0, deletions: 0, changes: 0 },
      { filename: 'moved.png', previous_filename: 'was.png', status: 'renamed', additions: 0, deletions: 0, changes: 0 },
      { filename: 'big.csv', status: 'modified', additions: 9000, deletions: 1, changes: 9001 },
      { filename: 'photo.jpg', status: 'added', additions: 0, deletions: 0, changes: 0 },
      { filename: 'a.ts', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1,2 @@\n one\n+two' }
    ])
    if (path.startsWith('repos/o/r/compare/')) return http(200, { merge_base_commit: { sha: base }, files: [] })
    if (path === `repos/o/r/contents/old.png?ref=${base}`) return http(200, png('A'))
    if (path === `repos/o/r/contents/new.png?ref=${head}`) return http(200, png('B')) // of the same length
    if (/contents\/(was|moved)\.png/.test(path)) return http(200, png('C'))
    return { stdout: http(404, { message: 'Not Found' }) }
  })
  const gh = new GitHub(exec, noSleep)
  const { files } = await buildRemoteReview(gh, ref)
  assert.deepEqual(files.map((f) => countsOf(f)), [undefined, undefined, undefined, 'binary', { plus: 1, minus: 0 }])
  assert.equal(calls.some((c) => c.path.includes('.png?')), false, 'opening it reads no picture')
  const read = async (path: string, sha: string) => (await pictureFile({ gh: { gh, pr: ref } }, path, sha))!.data
  const both = async (i: number) => countsOf(files[i]!, pictureChange(await read(files[i]!.previousPath!, base), await read(files[i]!.path, head)).same)
  assert.equal(await both(0), 'binary', 'renamed and changed')
  assert.deepEqual(await both(1), { plus: 0, minus: 0 }, 'only renamed')
})
