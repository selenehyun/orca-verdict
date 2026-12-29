// "로컬 워크트리로 열기" with a fake host and a fake git/gh: the commands run, in order, per case.
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { mock } from 'node:test'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { codeOf, paramsOf } from './i18n'
import { githubCom } from './github'

import { holdAutoOpen, openPrLocally, prInfo, run, sidebarRequests, type Run } from './pr-local'
import { ends, makeRepo, until } from './test-repo'

const ref = { owner: 'selenehyun', repo: 'verdict-sandbox', number: 1 }
const meta = (cross = false, canModify = false, state = 'OPEN') => JSON.stringify({ title: 'Verdict sync test', headRefName: 'fix/x', isCrossRepository: cross, maintainerCanModify: canModify, state })
const projects = [
  { id: 'sandbox', name: 'verdict-sandbox', kind: 'git', hostId: 'local', path: '/p/sandbox' },
  { id: 'vg', name: 'vg', kind: 'git', hostId: 'local', path: '/p/vg' },
  { id: 'remote', name: 'remote', kind: 'git', hostId: 'ssh:box', path: '/p/remote' }
]
const remotes: Record<string, string> = {
  '/p/sandbox': 'upstream\tgit@github.com:Selenehyun/Verdict-Sandbox.git (fetch)\nupstream\tgit@github.com:Selenehyun/Verdict-Sandbox.git (push)\n',
  '/p/vg': 'origin\thttps://github.com/selenehyun/vg (fetch)\n',
  '/p/remote': 'origin\tgit@github.com:selenehyun/verdict-sandbox.git (fetch)\n',
  '/p/fork': 'origin\tgit@github.com:someone/verdict-sandbox.git (fetch)\norigin\tgit@github.com:selenehyun/verdict-sandbox.git (push)\n'
}
function fake(opts: { cross?: boolean; canModify?: boolean; state?: string; workspaces?: unknown[]; made?: string; extra?: typeof projects; prAt?: Record<string, string>; branches?: Record<string, string>; atHead?: string; createFails?: boolean } = {}) {
  const calls: { method: string; params: unknown }[] = []
  const cmds: string[] = []
  let made = false
  let createFails = opts.createFails
  const orca = {
    host: {
      call: async (method: string, params: unknown) => {
        calls.push({ method, params })
        if (method === 'project.list') return { projects: [...projects, ...(opts.extra ?? [])], truncated: false }
        if (method === 'workspace.list') return { workspaces: [...(opts.workspaces ?? []), ...(made ? [{ id: 'ws-new', name: 'fix/x', projectId: 'sandbox', path: '/w/new', branch: opts.made ?? 'tim/fix-x' }] : [])], truncated: false }
        if (method === 'workspace.create') {
          if (createFails) {
            createFails = false
            throw new Error('create interrupted')
          }
          made = true
          return { workspaceId: 'ws-new' }
        }
        return {}
      }
    }
  } as unknown as OrcaWorkerApi
  const exec: Run = async (bin, args, cwd) => {
    cmds.push(`${cwd}$ ${bin} ${args.join(' ')}`)
    // A worktree's branch tracks the PR ref `prAt` names (this PR's when it names none).
    if (bin === 'gh' && args[1] === 'view' && args.at(-1)!.startsWith('url,')) return JSON.stringify({ url: `https://github.com/Selenehyun/${args[4]!.split('/')[1]}/pull/${args[2]}`, state: 'OPEN' })
    if (cwd.startsWith('/w/') && args[1] === '--symbolic-full-name') return `refs/heads/${(opts.workspaces as { path: string; branch: string }[]).find((w) => w.path === cwd)!.branch.replace('refs/heads/', '')}\n`
    if (cwd.startsWith('/w/') && args[0] === 'config' && args[1]!.endsWith('.merge')) return `refs/pull/${opts.prAt?.[cwd]?.split('/').at(-1) ?? 1}/head\n`
    if (args[0] === 'ls-remote') return 'git@github.com:Selenehyun/Verdict-Sandbox.git\n'
    if (bin === 'gh' && args[1] === 'view') return meta(opts.cross, opts.canModify, opts.state)
    if (args[0] === 'remote') return remotes[cwd] ?? ''
    if (args[0] === 'worktree') return (opts.workspaces ?? []).map((w) => `worktree x\nbranch refs/heads/${(w as { branch: string }).branch.replace('refs/heads/', '')}\n`).join('\n')
    // `branches`: local branches with their upstream merge ref.
    if (args[0] === 'rev-parse' && args[2] === '--quiet') return opts.branches?.[args[3].slice('refs/heads/'.length)] !== undefined ? (args[3] === `refs/heads/${opts.atHead}` ? 'a' : 'b').repeat(40) : Promise.reject(new Error(''))
    if (args[0] === 'for-each-ref') return Object.keys(opts.branches ?? {}).map((b) => `refs/heads/${b}\n`).join('')
    if (args[0] === 'rev-parse') return 'a'.repeat(40) + '\n'
    if (args[0] === 'config' && args.length > 2) return ''
    if (args[0] === 'config' && args[1].endsWith('.remote')) return 'upstream'
    if (args[0] === 'config') return opts.branches?.[/^branch\.(.*)\.merge$/.exec(args[1])![1]] ?? Promise.reject(new Error(''))
    return ''
  }
  return { orca, calls, cmds, exec }
}

test('the dialog preview: title, head branch, the matching local projects (by any remote), fork push note', async () => {
  const f = fake({ cross: true })
  const info = await prInfo(f.orca, ref, f.exec)
  assert.deepEqual({ ...info, projects: info.projects.map((p) => [p.id, p.remote]) }, { title: 'Verdict sync test', headRef: 'fix/x', cross: true, closed: false, canPush: false, projects: [['sandbox', 'upstream']] })
  assert.equal((await prInfo(fake({ cross: true, canModify: true }).orca, ref, fake({ cross: true, canModify: true }).exec)).canPush, true)
})

test('same-repo PR: fetch the head, create at it, gh pr checkout, track the PR branch, drop the branch Orca made, open', async () => {
  const f = fake()
  const steps: string[] = []
  const seen = new Set<string>()
  const out = await openPrLocally(f.orca, ref, undefined, (s) => steps.push(s), async (path) => `opened ${path}`, seen, f.exec)
  assert.deepEqual(out, { file: 'opened /w/new', workspaceId: 'ws-new', created: true })
  assert.deepEqual(steps, ['fetch', 'create', 'checkout', 'open'])
  assert.deepEqual(f.calls.find((c) => c.method === 'workspace.create')?.params, { projectId: 'sandbox', name: 'fix/x', baseBranch: 'a'.repeat(40), open: true })
  assert.deepEqual(f.cmds.filter((c) => !c.includes(' remote -v') && !c.includes('pr view') && !c.includes('--quiet') && !c.includes('worktree list') && !c.includes('for-each-ref')), [
    '/p/sandbox$ git fetch --no-tags upstream +refs/heads/fix/x:refs/remotes/upstream/fix/x',
    `/p/sandbox$ git rev-parse --verify refs/remotes/upstream/fix/x^{commit}`,
    '/w/new$ gh pr checkout 1 --repo selenehyun/verdict-sandbox',
    '/w/new$ git branch --set-upstream-to=upstream/fix/x',
    '/w/new$ git branch -d tim/fix-x'
  ])
  assert.ok(seen.has('ws-new'))
  assert.equal(holdAutoOpen.size, 0)
})

test('fork PR: fetch pull/<n>/head; gh pr checkout sets up the fork; no upstream of ours', async () => {
  const f = fake({ cross: true, made: 'fix/x' })
  await openPrLocally(f.orca, ref, undefined, () => {}, async () => 'x', new Set(), f.exec)
  const cmds = f.cmds.filter((c) => !c.includes(' remote -v') && !c.includes('pr view') && !c.includes('--quiet') && !c.includes('worktree list') && !c.includes('for-each-ref'))
  assert.equal(cmds[0], '/p/sandbox$ git fetch --no-tags upstream +refs/pull/1/head:refs/verdict/pull/upstream/1/head')
  assert.deepEqual(cmds.slice(2), ['/w/new$ gh pr checkout 1 --repo selenehyun/verdict-sandbox'])
})

test('a merged PR opens at its pull ref, never a branch made since under its name, on a branch of ours that tracks it', async () => {
  const f = fake({ state: 'MERGED', branches: { 'fix/x': 'refs/heads/fix/x' } })
  assert.deepEqual(await openPrLocally(f.orca, ref, undefined, () => {}, async (path) => path, new Set(), f.exec), { file: '/w/new', workspaceId: 'ws-new', created: true })
  assert.deepEqual(f.cmds.filter((c) => !c.includes(' remote -v') && !c.includes('pr view') && !c.includes('--quiet') && !c.includes('worktree list') && !c.includes('for-each-ref')), [
    '/p/sandbox$ git fetch --no-tags upstream +refs/pull/1/head:refs/verdict/pull/upstream/1/head',
    '/p/sandbox$ git rev-parse --verify refs/verdict/pull/upstream/1/head^{commit}',
    '/w/new$ git branch -m tim/fix-x pr-1',
    '/w/new$ git config branch.pr-1.remote upstream',
    '/w/new$ git config branch.pr-1.merge refs/pull/1/head'
  ])
})

test('a workspace already on the PR branch opens; nothing is created or fetched', async () => {
  const f = fake({ workspaces: [{ id: 'ws-1', name: 'fix-x', projectId: 'sandbox', path: '/w/1', branch: 'refs/heads/fix/x' }] })
  assert.deepEqual(await openPrLocally(f.orca, ref, undefined, () => {}, async (p) => p, new Set(), f.exec), { file: '/w/1', workspaceId: 'ws-1', created: false })
  assert.ok(!f.calls.some((c) => c.method === 'workspace.create'))
  assert.ok(!f.cmds.some((c) => c.includes('fetch')))
})

test('a workspace on a same-named branch of another PR (a fork\'s) is not reused: a new one, on a branch of its own', async () => {
  const f = fake({ cross: true, made: 'pr-1', prAt: { '/w/1': 'https://github.com/selenehyun/verdict-sandbox/pull/9' }, workspaces: [{ id: 'ws-1', name: 'fix-x', projectId: 'sandbox', path: '/w/1', branch: 'refs/heads/fix/x' }] })
  const out = await openPrLocally(f.orca, ref, undefined, () => {}, async (p) => p, new Set(), f.exec)
  assert.deepEqual(out, { file: '/w/new', workspaceId: 'ws-new', created: true })
  assert.ok(f.cmds.includes('/w/new$ gh pr checkout 1 --repo selenehyun/verdict-sandbox --branch pr-1'))
  // Opened again: the pr-1 worktree is this PR's.
  const again = fake({ cross: true, prAt: { '/w/1': 'https://github.com/selenehyun/verdict-sandbox/pull/9' }, workspaces: [{ id: 'ws-1', name: 'fix-x', projectId: 'sandbox', path: '/w/1', branch: 'refs/heads/fix/x' }, { id: 'ws-2', name: 'fix/x', projectId: 'sandbox', path: '/w/2', branch: 'pr-1' }] })
  assert.deepEqual(await openPrLocally(again.orca, ref, undefined, () => {}, async (p) => p, new Set(), again.exec), { file: '/w/2', workspaceId: 'ws-2', created: false })
})

test('a local branch of the PR head name that tracks something else (the owner\'s main, a fork PR from main) is left alone', async () => {
  const f = fake({ cross: true, branches: { 'fix/x': 'refs/heads/fix/x' } })
  await openPrLocally(f.orca, ref, undefined, () => {}, async () => 'x', new Set(), f.exec)
  assert.ok(f.cmds.includes('/w/new$ gh pr checkout 1 --repo selenehyun/verdict-sandbox --branch pr-1'))
  // One that already tracks this PR (an earlier checkout of it) is the PR's branch.
  const again = fake({ cross: true, branches: { 'fix/x': 'refs/pull/1/head' } })
  await openPrLocally(again.orca, ref, undefined, () => {}, async () => 'x', new Set(), again.exec)
  assert.ok(again.cmds.includes('/w/new$ gh pr checkout 1 --repo selenehyun/verdict-sandbox'))
})

test('the PR branch is a name nobody uses, chosen before the worktree is made: a pr-1 in another worktree, or of other work, is passed over', async () => {
  const other = 'https://github.com/selenehyun/verdict-sandbox/pull/9'
  const ws = (id: string, branch: string) => ({ id, name: id, projectId: 'sandbox', path: `/w/${id}`, branch })
  const f = fake({ cross: true, prAt: { '/w/1': other, '/w/2': other }, workspaces: [ws('1', 'fix/x'), ws('2', 'pr-1')], branches: { 'pr-1-2': 'refs/heads/mine' } })
  await openPrLocally(f.orca, ref, undefined, () => {}, async () => 'x', new Set(), f.exec)
  assert.ok(f.cmds.includes('/w/new$ gh pr checkout 1 --repo selenehyun/verdict-sandbox --branch pr-1-3'))
  // Opened again: that worktree is found by the name it got.
  const again = fake({ cross: true, prAt: { '/w/1': other, '/w/2': other }, workspaces: [ws('1', 'fix/x'), ws('2', 'pr-1'), ws('3', 'pr-1-3')] })
  assert.equal((await openPrLocally(again.orca, ref, undefined, () => {}, async () => 'x', new Set(), again.exec)).workspaceId, '3')
})

test('no project, or several without a choice: a reason, nothing created', async () => {
  const none = fake()
  const e1 = await openPrLocally(none.orca, { ...ref, repo: 'other' }, undefined, () => {}, async () => 'x', new Set(), none.exec).catch((e: Error) => e)
  assert.equal(codeOf((e1 as Error).message), 'gh.local.noProject')
  const two = fake({ extra: [{ id: 'sandbox2', name: 'sandbox 2', kind: 'git', hostId: 'local', path: '/p/sandbox' }] })
  const e2 = await openPrLocally(two.orca, ref, undefined, () => {}, async () => 'x', new Set(), two.exec).catch((e: Error) => e)
  assert.equal(codeOf((e2 as Error).message), 'gh.local.pick')
  const picked = await openPrLocally(two.orca, ref, 'sandbox2', () => {}, async () => 'x', new Set(), two.exec)
  assert.equal(picked.created, true)
  assert.ok(!none.calls.some((c) => c.method === 'workspace.create'))
})

test('a failed step surfaces its error and leaves the auto-open hold released', async () => {
  const f = fake()
  const exec: Run = async (bin, args, cwd) => (bin === 'gh' && args[1] === 'checkout' ? Promise.reject(new Error("fatal: 'fix/x' is already checked out at '/p/sandbox'")) : f.exec(bin, args, cwd))
  const e = await openPrLocally(f.orca, ref, undefined, () => {}, async () => 'x', new Set(), exec).catch((x: Error) => x)
  assert.match((e as Error).message, /already checked out/)
  assert.equal(holdAutoOpen.size, 0)
})

test('retry worktree preparation from fetch, creation, checkout or open failures', async () => {
  for (const failure of ['fetch', 'create', 'checkout', 'open']) {
    const f = fake({ createFails: failure === 'create' })
    let failed = false
    const exec: Run = (bin, args, cwd) => {
      if (!failed && (failure === 'fetch' && args[0] === 'fetch' || failure === 'checkout' && bin === 'gh' && args[1] === 'checkout')) {
        failed = true
        return Promise.reject(new Error(`${failure} interrupted`))
      }
      return f.exec(bin, args, cwd)
    }
    const checkpoint = {}
    const open = () => openPrLocally(f.orca, ref, 'sandbox', () => {}, async (path) => {
      if (failure === 'open' && !failed) {
        failed = true
        throw new Error('open interrupted')
      }
      return path
    }, new Set(), exec, checkpoint)
    await assert.rejects(open(), new RegExp(`${failure} interrupted`))
    assert.deepEqual(await open(), { file: '/w/new', workspaceId: 'ws-new', created: true })
    assert.equal(f.calls.filter(({ method }) => method === 'workspace.create').length, failure === 'create' ? 2 : 1)
  }
})

test('presses that wait for one fetch: one worktree for a PR, also after one that failed, and a branch of its own for another PR from the same branch', async () => {
  const f = fake({ createFails: true })
  const taken: string[] = []
  let arrive!: () => void
  const fetched = new Promise<void>((done) => (arrive = done))
  let waiting = 0
  const exec: Run = async (bin, args, cwd) => {
    if (args[0] === 'fetch') return waiting++, fetched.then(() => '')
    if (args[0] === 'worktree') return taken.map((b) => `branch refs/heads/${b}\n`).join('')
    if (args[1] === 'checkout') taken.push(args[args.indexOf('--branch') + 1 || args.length] ?? 'fix/x')
    return f.exec(bin, args, cwd)
  }
  const press = (number: number) => openPrLocally(f.orca, { ...ref, number }, undefined, () => {}, async (path) => path, new Set(), exec)
  const presses = [press(1), press(1), press(1), press(2)]
  await until(() => waiting === 4, 'all of them fetch')
  arrive()
  assert.deepEqual((await Promise.allSettled(presses)).map((x) => x.status === 'fulfilled' && x.value.created), [false, true, false, true])
  assert.equal(f.calls.filter((c) => c.method === 'workspace.create').length, 3)
  assert.deepEqual(taken, ['fix/x', 'pr-2'])
})

test('a server that does not answer within the time of the press: the person is told, and no worktree is made', async () => {
  const server = createServer(() => {})
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/o/r.git`
  const repo = await makeRepo()
  const f = fake()
  const now = Date.now
  const exec: Run = (bin, args, cwd, timeout) => {
    if (args[1] === 'view') Date.now = () => now() + 99_700 // GitHub took most of the time
    return args[0] === 'fetch' ? run('git', ['fetch', '--no-tags', url, 'main'], repo.root, timeout) : f.exec(bin, args, cwd)
  }
  try {
    const e = await ends(openPrLocally(f.orca, ref, undefined, () => {}, async () => 'x', new Set(), exec)).catch((x: Error) => x) as Error
    assert.equal(codeOf(e.message), 'gh.fetching')
    assert.ok(!f.calls.some((c) => c.method === 'workspace.create'))
  } finally {
    Date.now = now
    server.closeAllConnections()
    server.close()
    await rm(repo.root, { recursive: true, force: true })
  }
})

test('a fetch still bringing data when the time of the press is over goes on, and the next press gets its commits', async () => {
  const [from, to] = [await makeRepo(), await makeRepo()]
  const served = join(to.root, 'served')
  // Talks for longer than the time of a press and the longest silence, both a thirtieth here, before it sends the commits.
  const slow = `--upload-pack=echo >> '${served}'; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do echo busy >&2; sleep 0.3; done; git-upload-pack`
  const press = () => ends(run('git', ['fetch', '--no-tags', slow, from.root, 'feature:refs/verdict/slow'], to.root))
  const real = setTimeout
  globalThis.setTimeout = ((f: () => void, ms?: number) => real(f, (ms ?? 0) / 30)) as typeof setTimeout
  try {
    await from.git('commit', '-q', '--allow-empty', '-m', 'only there')
    assert.equal(codeOf((await press().catch((e: Error) => e) as Error).message), 'gh.fetching')
    await press()
    assert.equal(await readFile(served, 'utf8'), '\n', 'one fetch for both presses')
    assert.equal(await to.git('rev-parse', 'refs/verdict/slow'), await from.git('rev-parse', 'feature'))
  } finally {
    globalThis.setTimeout = real
    for (const { root } of [from, to]) await rm(root, { recursive: true, force: true })
  }
})

test('a fetch whose server says nothing for 90 seconds is ended, and the next press starts a new one', async () => {
  let asked = 0
  const server = createServer(() => void asked++)
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  const { root } = await makeRepo()
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/o/r.git`
  try {
    for (const nth of [1, 2]) {
      mock.timers.enable({ apis: ['setTimeout'] })
      const press = run('git', ['fetch', '--no-tags', url, 'main'], root)
      await until(() => asked === nth, 'git asked the server')
      mock.timers.tick(90_000)
      const e = await ends(press).catch((x: Error) => x) as Error
      mock.timers.reset()
      assert.deepEqual([codeOf(e.message), paramsOf(e.message)], ['gh.late', { command: 'git fetch' }])
    }
  } finally {
    mock.timers.reset()
    server.closeAllConnections()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('after a force-push the old local branch is left alone; one behind the PR, or with commits of the person on top, is used', async () => {
  for (const [local, cross, branch] of [['main', false, ''], ['feature', false, ''], ['mine', false, ''], ['old', false, ' --branch pr-1'], ['main', true, ''], ['mine', true, ' --branch pr-1'], ['old', true, ' --branch pr-1']] as const) {
    const { root, git } = await makeRepo()
    await git('branch', 'old')
    await git('commit', '-q', '--amend', '-m', 'rebased')
    await git('switch', '-q', '-c', 'mine')
    await git('commit', '-q', '--allow-empty', '-m', 'mine')
    const f = fake({ cross, branches: { 'fix/x': cross ? 'refs/pull/1/head' : 'refs/heads/fix/x' } })
    const exec: Run = (bin, args, cwd) => (args[0] === 'merge-base' ? git(...args.map((a) => (a === 'refs/heads/fix/x' ? local : a === 'a'.repeat(40) ? 'feature' : a))) : f.exec(bin, args, cwd))
    await openPrLocally(f.orca, ref, undefined, () => {}, async () => 'x', new Set(), exec)
    assert.ok(f.cmds.includes(`/w/new$ gh pr checkout 1 --repo selenehyun/verdict-sandbox${branch}`), `${local} ${cross}`)
    await rm(root, { recursive: true, force: true })
  }
})

test('a malformed PR never reaches git or gh', async () => {
  const f = fake()
  const e = await prInfo(f.orca, { owner: 'o;x', repo: 'r', number: 1 }, f.exec).catch((x: Error) => x)
  assert.equal(codeOf((e as Error).message), 'gh.badUrl')
  assert.deepEqual(f.cmds, [])
})

test('a project is matched by the URL it fetches from, not one it only pushes to', async () => {
  const f = fake({ extra: [{ id: 'fork', name: 'fork', kind: 'git', hostId: 'local', path: '/p/fork' }] })
  assert.deepEqual((await prInfo(f.orca, ref, f.exec)).projects.map((p) => p.id), ['sandbox'])
})

test('a closed PR: a branch that would nest with one here (fix beside fix/x) is passed over; our pr-1 at its head is taken again', async () => {
  const f = fake({ state: 'CLOSED', branches: { fix: 'refs/heads/fix' } })
  await openPrLocally(f.orca, ref, undefined, () => {}, async (path) => path, new Set(), f.exec)
  assert.ok(f.cmds.includes('/w/new$ git branch -m tim/fix-x pr-1'))
  const again = fake({ state: 'CLOSED', branches: { 'fix/x': 'refs/heads/fix/x', 'pr-1': 'refs/pull/1/head' }, atHead: 'pr-1' })
  await openPrLocally(again.orca, ref, undefined, () => {}, async (path) => path, new Set(), again.exec)
  assert.ok(again.cmds.includes('/w/new$ git switch pr-1'))
  assert.ok(!again.cmds.some((c) => c.includes('branch -d') || c.includes('branch -D') || c.includes('branch -m')), 'never deleted nor renamed over')
  // Our pr-1 moved on since (diverged): it stays as it is, and the new worktree's branch takes the next name.
  const moved = fake({ state: 'CLOSED', branches: { 'fix/x': 'refs/heads/fix/x', 'pr-1': 'refs/pull/1/head' } })
  await openPrLocally(moved.orca, ref, undefined, () => {}, async (path) => path, new Set(), moved.exec)
  assert.ok(moved.cmds.includes('/w/new$ git branch -m tim/fix-x pr-1-2'))
  assert.ok(!moved.cmds.some((c) => c.includes('branch -d') || c.includes('branch -D') || c.includes('switch')))
})

test("what an earlier version kept where a same-repo PR's branch is fetched to makes way for it; nothing of a person's is deleted, and a fork or closed PR deletes nothing", async () => {
  const origin = await makeRepo()
  await origin.git('branch', 'pr/3/x', 'feature')
  for (const n of [1, 2]) await origin.git('update-ref', `refs/pull/${n}/head`, 'feature')
  const refsAfter = async (opts: Parameters<typeof fake>[0]) => {
    const clone = await mkdtemp(join(tmpdir(), 'clone-'))
    const git = (...args: string[]) => run('git', args, clone)
    await git('clone', '-q', '-o', 'upstream', '--single-branch', '-b', 'main', origin.root, '.')
    // In the way: upstream/pr/3. A person's: another PR head, another remote's, a branch and a tag of the same name.
    for (const r of ['refs/remotes/upstream/pr/3', 'refs/remotes/upstream/pr/31', 'refs/remotes/other/pr/3', 'refs/heads/pr/3', 'refs/tags/pr/3']) await git('update-ref', r, 'HEAD')
    const refs = async () => (await git('for-each-ref', '--format=%(refname)')).trim().split('\n')
    const before = await refs()
    const f = fake(opts)
    const exec: Run = async (bin, args, cwd) => {
      if (bin === 'git' && cwd === '/p/sandbox' && args[0] !== 'remote') return git(...args)
      const out = await f.exec(bin, args, cwd)
      return bin === 'gh' ? out.replace('fix/x', 'pr/3/x') : out
    }
    await openPrLocally(f.orca, ref, undefined, () => {}, async () => 'x', new Set(), exec)
    const after = await refs()
    await rm(clone, { recursive: true, force: true })
    return { gone: before.filter((r) => !after.includes(r)), made: after.filter((r) => !before.includes(r)) }
  }
  assert.deepEqual(await refsAfter({}), { gone: ['refs/remotes/upstream/pr/3'], made: ['refs/remotes/upstream/pr/3/x'] })
  const pulled = { gone: [], made: ['refs/verdict/pull/upstream/1/head'] }
  assert.deepEqual([await refsAfter({ cross: true }), await refsAfter({ state: 'CLOSED' }), await refsAfter({ state: 'MERGED' })], [pulled, pulled, pulled])
  await rm(origin.root, { recursive: true, force: true })
})

for (const [input, number, state] of [['#1284', 1284, 'MERGED'], ['1391', 1391, 'OPEN']] as const) {
  test(`finds ${input} directly even when that PR is outside the loaded list`, async () => {
    const host = mockHost({ capabilities: ['workspace:read'], results: {
      'project.list': { projects: [{ id: 'shop', name: 'Shop', kind: 'git', hostId: 'local', path: '/sample/shop' }], truncated: false }
    } })
    const worker = await mountWorker({ default: orca => {
      sidebarRequests(orca, async () => {}, {
        localAccount: async () => 'octo',
        remotes: async () => 'origin https://github.com/example/shop.git (fetch)',
        gh: githubCom(async (_, stdin) => {
          const { query, variables } = JSON.parse(stdin!)
          assert.match(query, /pullRequest\(number: \$number\)/)
          assert.deepEqual([variables.owner0, variables.name0, variables.number], ['example', 'shop', number])
          const data = {
            viewer: { login: 'octo' },
            repo0: { id: 'repo', pullRequest: { number, state, title: 'Refresh receipts', author: { login: 'octo' }, mergedAt: '2026-12-22T12:00:00Z' } },
            open0: { issueCount: 0, nodes: [], pageInfo: { hasNextPage: false } },
            closed0: { issueCount: 0, nodes: [], pageInfo: { hasNextPage: false } }
          }
          return { code: 0, stdout: `HTTP/2.0 200 OK\nContent-Type: application/json\n\n${JSON.stringify({ data })}`, stderr: '' }
        })
      })
    } }, { host })
    try {
      const reply = await worker.request('prs.search', { account: 'octo', query: input })
      assert.ok(reply.ok)
      assert.deepEqual(reply.value.exact, [{
        key: 'example/shop', project: 'Shop', number, title: 'Refresh receipts', author: 'octo',
        ...(state === 'MERGED' && { state: 'merged', ended: 1797940800000 })
      }])
      assert.deepEqual(host.data().storage, {})
    } finally {
      worker.deactivate()
    }
  })
}
