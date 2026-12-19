// The worker's PR requests over a real git clone and a fake `gh` on PATH: which PR, which commit, which workspace.
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, test } from 'orca/testing'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { workspaceForPr } from './agent-session'
import { parseReview } from './format'
import { githubRequests, openPullRequest } from './gh-worker'
import { run } from './git'
import { ghPrChecks } from './github'
import { makeRepo } from './test-repo'

/** Runs `body` with a `gh` whose answer is the JS `reply` (args, cwd, n = how often it ran) → [exit code, stdout, stderr]. */
async function withGh(reply: string, body: () => Promise<void>) {
  const bin = await mkdtemp(join(tmpdir(), 'fake-gh-'))
  await writeFile(join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs')
const args = process.argv.slice(2), cwd = process.cwd(), log = ${JSON.stringify(join(bin, 'n'))}
fs.appendFileSync(log, '.')
const n = fs.readFileSync(log, 'utf8').length
const api = (b) => [0, 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + JSON.stringify(b)]
const [code, out, err] = (() => { ${reply} })()
process.stdout.write(out ?? ''); process.stderr.write(err ?? ''); process.exitCode = code
`)
  await chmod(join(bin, 'gh'), 0o755)
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  try {
    await body()
  } finally {
    process.env.PATH = path
    await rm(bin, { recursive: true, force: true })
  }
}
const prApi = (owner: string, head: string, base: string) => `const path = args.at(-1)
return api(path.includes('/files') ? [{ filename: 'src/a.ts', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1,2 @@\\n one\\n+two' }]
  : path.includes('/compare/') ? { merge_base_commit: { sha: '${base}' } }
  : { title: 'T', body: null, html_url: 'https://github.com/${owner}/app/pull/3', changed_files: 1, head: { sha: '${head}' }, base: { sha: '${base}', ref: 'main' } })`
const sha = async (root: string, ref: string) => (await run(root, ['rev-parse', ref])).trim()

test('an Enterprise Managed User PR (owner with _) opens: its review file is written and reads back', async () => {
  const { root } = await makeRepo()
  await withGh(prApi('jdoe_acme', '1'.repeat(40), '2'.repeat(40)), async () => {
    const opened: string[] = []
    const rel = await openPullRequest({ log: () => {} } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => ({ id: 'w', name: 'w', path: root }), openInEditor: async (_ws, r) => void opened.push(r), tabWs: async () => assert.fail('no tab') }, { owner: 'jdoe_acme', repo: 'app', number: 3 }, root)
    assert.deepEqual(opened, ['.orca/reviews/gh-jdoe_acme-app-3.orcareview'])
    const read = parseReview(await readFile(join(root, rel), 'utf8'))
    assert.equal(read.ok && read.review.github?.owner, 'jdoe_acme')
  })
  await rm(root, { recursive: true, force: true })
})

test('새로고침 of a checkout review brings the PR head into its clone before the review is pinned to it, and refuses when it cannot', async () => {
  const origin = await makeRepo()
  const clone = await mkdtemp(join(tmpdir(), 'clone-'))
  await run(clone, ['clone', '-q', '--no-local', '--single-branch', '-b', 'main', origin.root, '.'])
  await origin.git('update-ref', 'refs/pull/3/head', 'feature')
  const head = await sha(origin.root, 'feature')
  type Fresh = (i: { github: object; checkout?: true }, at: { panel: { id: string } }) => Promise<{ review: { github: { headSha: string } } }>
  const handlers: Record<string, Fresh> = {}
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: Fresh) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => assert.fail('not the focused workspace'), openInEditor: async () => {}, tabWs: async () => ({ id: 'w', name: 'w', path: clone }) })
  const github = { owner: 'o', repo: 'app', number: 3 }
  const has = (c: string) => run(clone, ['cat-file', '-e', `${c}^{commit}`]).then(() => true, () => false)
  await withGh(prApi('o', head, await sha(origin.root, 'main')), async () => {
    assert.equal(await has(head), false)
    assert.equal((await handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } })).review.github.headSha, head)
    assert.equal(await has(head), true)
  })
  await withGh(prApi('o', 'd'.repeat(40), await sha(origin.root, 'main')), async () => {
    await assert.rejects(handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } }))
    await handlers['gh.fresh']!({ github }, { panel: { id: 'tab' } }) // a PR opened by URL reads no clone
  })
  // The PR's repo is a remote whose URL does not say so (an SSH host alias); origin, the person's fork, has no such PR.
  const pushed = await sha(origin.root, 'feature')
  await run(clone, ['update-ref', '-d', 'refs/verdict/pull/origin/3/head'])
  await run(clone, ['remote', 'rename', 'origin', 'upstream'])
  const fork = await makeRepo()
  await run(clone, ['remote', 'add', 'origin', fork.root])
  await origin.git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'next')
  await origin.git('update-ref', 'refs/pull/3/head', 'feature')
  const next = await sha(origin.root, 'feature')
  // A remote that is another repo's: never asked for this one's PR, even when it would answer.
  await writeFile(join(clone, 'ssh.sh'), `#!/bin/sh\nexec git upload-pack '${origin.root}'\n`, { mode: 0o755 })
  await run(clone, ['config', 'core.sshCommand', join(clone, 'ssh.sh')])
  await run(clone, ['remote', 'add', 'another', 'git@github.com:x/app.git'])
  await withGh(prApi('o', next, await sha(origin.root, 'main')), async () => {
    assert.equal((await handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } })).review.github.headSha, next)
    assert.equal(await has(next), true)
  })
  assert.equal((await run(clone, ['for-each-ref', '--format=%(refname)', 'refs/verdict/pull/another'])).trim(), '')
  // Unless that is the PR's repo under its old name.
  await origin.git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'last')
  await origin.git('update-ref', 'refs/pull/3/head', 'feature')
  const last = await sha(origin.root, 'feature')
  await withGh(`if (args.at(-1) === 'repos/x/app') return api({ full_name: 'O/app' })\n${prApi('o', last, await sha(origin.root, 'main'))}`, async () => {
    await handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } })
    assert.equal(await sha(clone, 'refs/verdict/pull/another/3/head'), last)
  })
  // gh.lines: a file's own diff between two commits, from the clone; what it cannot read is left out.
  await withGh(`return [1, 'HTTP/2.0 404 Not Found\\nX-Fake: 1\\n\\n{}']`, async () => {
    const at = (c: string, path: string) => ({ sha: c, path })
    const main = await sha(origin.root, 'main')
    const asks = { 'head:src/a.ts': { from: at(main, 'src/a.ts'), to: at(pushed, 'src/a.ts') }, 'head:gone.ts': { from: at(main, 'gone.ts'), to: at(pushed, 'gone.ts') } }
    const { maps } = (await (handlers['gh.lines'] as unknown as (i: object, at: object) => Promise<{ maps: Record<string, { hunks: { header: string }[] }> }>)({ github, checkout: true, asks }, { panel: { id: 'tab' } }))
    assert.deepEqual(Object.entries(maps).map(([k, f]) => [k, f.hunks.map((h) => h.header)]), [['head:src/a.ts', ['@@ -1,3 +1,4 @@']]])
  })
  for (const d of [origin.root, clone, fork.root]) await rm(d, { recursive: true, force: true })
})

test("a review's checks are its own branch's PR's, with the commit they ran on", async () => {
  const { root, git } = await makeRepo()
  await git('branch', '2024', 'main') // gh would read it as PR #2024
  await git('branch', 'pr-12', 'main')
  await git('config', 'branch.pr-12.merge', 'refs/pull/12/head')
  // The head moves from a1 to b2 while the first checks are read.
  await withGh(`const at = args[args.indexOf('checks') + 1]
if (args[1] === 'list') return [0, JSON.stringify(args[3] === '2024' ? [{ url: 'https://github.com/o/app/pull/7', state: 'OPEN', isCrossRepository: false }] : [])]
if (args[1] === 'view' && args.includes('headRefOid')) return [0, n < 4 ? 'a1' : 'b2']
if (args[1] === 'view') return [0, JSON.stringify({ url: 'https://github.com/o/app/pull/' + args[2] })]
return [0, JSON.stringify([{ name: 'ci of ' + at, bucket: n < 4 ? 'pass' : 'fail' }])]`, async () => {
    assert.deepEqual(await ghPrChecks(root, '2024'), { available: true, json: '[{"name":"ci of 7","bucket":"fail"}]', sha: 'b2' })
    assert.deepEqual(await ghPrChecks(root, 'pr-12'), { available: true, json: '[{"name":"ci of 12","bucket":"fail"}]', sha: 'b2' })
    assert.deepEqual(await ghPrChecks(root, 'feature', { owner: 'o', repo: 'app', number: 5 }), { available: true, json: '[{"name":"ci of 5","bucket":"fail"}]', sha: 'b2' })
  })
  await rm(root, { recursive: true, force: true })
})

test('a question about a PR goes to its own worktree, not to a pr-12 branch of something else', async () => {
  const repos = await Promise.all([makeRepo(), makeRepo()])
  for (const r of repos) await r.git('remote', 'add', 'origin', 'git@github.com:o/app.git')
  const [byHand, real] = repos.map((r) => r.root) as [string, string]
  const workspaces = [{ id: 'hand', name: 'hand', path: byHand, branch: 'refs/heads/pr-12', hostId: 'local' }, { id: 'real', name: 'real', path: real, branch: 'refs/heads/fix/timeout', hostId: 'local' }]
  const orca = { host: { call: async () => ({ workspaces }) } } as unknown as OrcaWorkerApi
  await withGh(`return cwd === ${JSON.stringify(byHand)} ? [1, '', 'no pull requests found for branch "pr-12"'] : [0, JSON.stringify({ url: 'https://github.com/O/app/pull/12' })]`, async () => {
    assert.equal((await workspaceForPr(orca, 'o/app', 'fix/timeout', 12))?.id, 'real')
  })
  // gh that says nothing about it: the branch name stands.
  await withGh(`return [4, '', 'gh auth login']`, async () => assert.equal((await workspaceForPr(orca, 'o/app', 'fix/timeout', 12))?.id, 'hand'))
  for (const d of [byHand, real]) await rm(d, { recursive: true, force: true })
})

test("a review's PR is the one of its branch in the repo it comes from, whatever is checked out", async () => {
  const { root, git } = await makeRepo()
  // `me/fork` (a remote's name may hold a slash) has its own fix; so have the PR's repo and, checked out, `feature`.
  for (const [name, url] of [['origin', 'https://github.com/o/app.git'], ['me/fork', 'git@github.com:me/app.git'], ['mirror', 'https://internal-github.com/o/app.git']]) await git('remote', 'add', name!, url!)
  for (const r of ['origin/fix', 'me/fork/fix', 'origin/feature', 'origin/mine']) await git('update-ref', `refs/remotes/${r}`, 'main')
  await git('branch', 'theirs', 'main')
  await git('config', 'branch.theirs.remote', 'git@github.com:me/app.git') // as gh pr checkout writes a fork's
  await git('config', 'branch.theirs.merge', 'refs/heads/fix')
  const { prOfHead } = await import('./github')
  const pr = (n: number, owner: string, cross: boolean) => ({ url: `https://github.com/o/app/pull/${n}`, state: 'OPEN', isCrossRepository: cross, headRepositoryOwner: { login: owner }, headRepository: { name: 'app' } })
  await withGh(`if (args[1] === 'view') return [0, '{"url":"https://github.com/o/app/pull/1"}']
return [0, JSON.stringify(args[3] === 'fix' ? ${JSON.stringify([pr(16, 'me', true), pr(9, 'o', false)])} : [])]`, async () => {
    const of = (head?: string) => prOfHead(root, head).then((x) => x.number, (e: { code: string }) => e.code)
    assert.deepEqual([await of('origin/fix'), await of('me/fork/fix'), await of('theirs'), await of('origin/mine')], [9, 16, 16, 'noPr'])
    assert.deepEqual([await of('feature'), await of()], [1, 1], 'the checked-out branch: gh reads its config')
  })
  await rm(root, { recursive: true, force: true })
})
