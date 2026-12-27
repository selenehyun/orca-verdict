// "REVIEW.md 초안 만들기": when the row may show, and what a press does, over real git repositories and a fake host.
import { MCP_NAME, REVIEW_EXT } from './build.mjs'
import type { OrcaWorkerApi } from 'orca/worker'
import { afterEach, assert, hostError, mountWorker, test } from 'orca/testing'
import { mkdir, mkdtemp, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { run } from './git'
import { paramsOf, text } from './i18n'
import { callTool } from '../mcp/tools'
import { reviewMdProject } from './pr-local'
import { makeRepo, strict, tagsOf, until, usedVerdictHost as mockHost } from './test-repo'
import * as main from './worker'

const PROMPT = 'Draft a REVIEW.md for the repository in this worktree. Verdict made the worktree for this, from the default branch. ' +
  `Call the ${MCP_NAME} MCP tool review_guide with { topic: "init-review-md" } and follow the skill it returns. If you do not have that tool, stop and tell the person. ` +
  'Hand the draft over as a Verdict review, as its last section says: Verdict opens it for the person once your turn ends. ' +
  'Commit, push or open a pull request only when the person asks for it.'

const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo()
})
const rest = ({ local: _, ...more }: { local?: true } & Record<string, unknown>) => more as { draft?: { kind: string; starting?: true }; notice?: object; away?: true }
let n = 0
/** A tab on a local review of `feature`; its project's remote has one commit more on `main` than the clone knows. */
async function rig(project: { kind?: string; hostId?: string } | null = {}) {
  const { root, git } = await makeRepo()
  const far = await mkdtemp(join(tmpdir(), 'review-md-'))
  cleanups.push(() => Promise.all([root, far].map((dir) => rm(dir, { recursive: true, force: true }))))
  await git('clone', '-q', '--bare', '-b', 'main', root, join(far, 'origin.git'))
  await git('remote', 'add', 'origin', join(far, 'origin.git'))
  const newest = (await git('commit-tree', 'main^{tree}', '-p', 'main', '-m', 'newer')).trim()
  await git('push', '-q', 'origin', `${newest}:refs/heads/main`)
  await git('update-ref', '-d', 'refs/remotes/origin/main')

  // The agent picker reads the installed agents from Orca's CLI.
  const cli = join(far, 'orca')
  await writeFile(cli, `#!/bin/sh\necho '{"ok":true,"result":{"agents":[{"id":"claude","name":"Claude","default":true},{"id":"codex","name":"Codex","default":false}]}}'\n`, { mode: 0o755 })
  const before = process.env.ORCA_CLI_COMMAND
  process.env.ORCA_CLI_COMMAND = cli
  cleanups.push(() => before === undefined ? delete process.env.ORCA_CLI_COMMAND : process.env.ORCA_CLI_COMMAND = before)

  const id = `project-${++n}`
  const at = { project: id, launch: () => ({ terminalId: 't-draft' }) as unknown, agents: [] as object[], terminals: [] as object[], made: 0, path: '' }
  const row = (id: string, name: string, path: string, projectId: string | null) => ({ id, kind: 'worktree', name, path, branch: name, hostId: 'local', projectId })
  const host = mockHost({ settings: { fixAgent: 'codex' }, results: {
    'workspace.list': () => ({ workspaces: [row('reviewed', 'feature', root, project && at.project), ...Array.from({ length: at.made }, (_, i) => row(`draft-${i + 1}`, `review-md-${i + 1}`, at.path || `/w/${i + 1}`, id))], truncated: false }),
    'project.list': () => ({ projects: project ? [{ id: at.project, name: 'app', kind: 'git', hostId: 'local', path: root, hidden: false, ...project }] : [], truncated: false }),
    'workspace.create': () => ({ workspaceId: `draft-${++at.made}` }),
    'agents.list': ({ workspaceId }: { workspaceId: string }) => ({ agents: workspaceId.startsWith('draft') ? at.agents : [] }),
    'agent.launch': () => at.launch(),
    'editor.open': { opened: true },
    'workspace.open': { opened: true },
    'terminal.list': () => ({ terminals: at.terminals, truncated: false })
  } })
  let worker = await mountWorker(main, { host })
  cleanups.push(() => worker.deactivate())
  const file = join(root, '.orca', 'reviews', `t${REVIEW_EXT}`)
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  await writeFile(file, JSON.stringify({ version: 4, id: 't', title: 'T', files: [{ path: 'src/a.ts', hunks: [] }], findings: [] }))
  const bind = async () => worker.request('review.bind', { title: 'T', findingIds: [], id: 't', tags: await tagsOf(file) })
  await bind()
  const agent = (state?: string) => { at.agents = state ? [{ terminalId: 't-draft', title: null, agent: 'codex', state, stateStartedAt: 1 }] : [] }
  return {
    worker, id, agent,
    /** The draft's worktree on disk, with a REVIEW.md in it. */
    write: async () => {
      at.path = join(far, 'draft')
      await git('clone', '-q', '-b', 'main', join(far, 'origin.git'), at.path)
      await writeFile(join(at.path, 'REVIEW.md'), '# Reviewing\n\n- `src/a.ts`: read it first.\n')
    },
    /** The review an agent hands over with Verdict's own tool. */
    handOver: () => callTool('review_create', { id: 'draft', title: 'REVIEW.md', files: [{ path: 'REVIEW.md', status: 'untracked' }], findings: [
      strict({ id: 'a', file: 'REVIEW.md', line: 3, severity: 'note', title: 'A reviewer skips a.ts' }, '- `src/a.ts`: read it first.')
    ].map((f) => ({ ...f, message: 'It broke twice.', kind: 'improvement' })) }, { cwd: at.path }),
    status: (state: 'working' | 'done') => (agent(state), worker.emit('agent.status.changed', { workspaceId: 'draft-1', workspaceListId: 'draft-1', paneKey: 'p', terminalId: 't-draft', state, receivedAt: 1 })),
    state: async () => rest(await worker.request('skills.draft', {})),
    putAway: async () => rest(await worker.request('skills.draft', { away: true })),
    /** Orca has a project of the repository here. */
    local: async () => (await worker.request('skills.draft', {})).local,
    add: () => worker.request('skills.draftReviewMd', { adds: true }),
    seen: (open?: true) => worker.request('skills.draftSeen', { project: id, ...(open ? { open } : {}) }),
    opened: () => host.callsOf('editor.open'),
    restart: async () => {
      await worker.deactivate()
      worker = await mountWorker(main, { host })
      await bind()
    }, far, root, git, host, at, newest,
    rules: (base = 'main') => worker.request('review.rules', { base, ask: false }),
    draft: () => worker.request('skills.draftReviewMd', {}),
    launches: () => host.callsOf('agent.launch'), creates: () => host.callsOf('workspace.create')
  }
}

test('the row is offered only where the base branch is known to have no REVIEW.md', async () => {
  const { root, git, rules } = await rig()
  assert.deepEqual(await rules(), { hash: '', rules: [], draftable: true })
  assert.equal(await rules('gone'), null, 'not read: unknown')
  await git('checkout', '-q', 'main')
  for (const add of [() => writeFile(join(root, 'REVIEW.md'), 'Skim tests.'), () => writeFile(join(root, 'REVIEW.md'), ''), () => writeFile(join(root, 'REVIEW.md'), 'x'.repeat(32 * 1024 + 1)), () => symlink('src/a.ts', join(root, 'REVIEW.md'))]) {
    await rm(join(root, 'REVIEW.md'), { force: true })
    await add()
    await git('add', 'REVIEW.md')
    await git('commit', '-q', '-m', 'docs')
    assert.equal((await rules())?.draftable, undefined)
  }
})

test('no row where no worktree can be made: an SSH project, a plain folder, a repository Orca does not know', async () => {
  for (const project of [{ hostId: 'ssh:box' }, { kind: 'folder' }, null]) {
    const { rules, draft, creates } = await rig(project)
    assert.deepEqual(await rules(), { hash: '', rules: [] })
    await assert.rejects(draft(), /skills\.draftNoProject/)
    assert.deepEqual(creates(), [])
  }
})

test('a PR’s draft goes to a local project of its repository, the tab’s own first', async () => {
  const project = (id: string, hostId = 'local') => ({ id, name: id, kind: 'git', hostId, path: `/p/${id}` })
  const orca = { host: { call: async (method: string) => method === 'project.list'
    ? { projects: [project('far', 'ssh:box'), project('other'), project('first'), project('second')] }
    : { workspaces: [{ id: 'in-second', projectId: 'second' }, { id: 'in-other', projectId: 'other' }] } } } as unknown as OrcaWorkerApi
  const exec = async (_bin: string, _args: string[], cwd: string) => `upstream\thttps://github.com/${cwd === '/p/other' ? 'o/other' : 'o/app'}.git (fetch)\n`
  const of = async (tab: string, repo = 'app') => (await reviewMdProject(orca, { id: tab }, { owner: 'o', repo }, exec))?.id
  assert.deepEqual([await of('in-second'), await of('in-other'), await of('in-other', 'unknown')], ['second', 'first', undefined])
})

/** `rig` whose default branch has a REVIEW.md. */
async function withReviewMd() {
  const r = await rig()
  const push = async (text: string, on: string) => {
    await r.git('checkout', '-q', '--detach', on)
    await writeFile(join(r.root, 'REVIEW.md'), text)
    await r.git('add', 'REVIEW.md')
    await r.git('commit', '-q', '-m', 'docs')
    await r.git('push', '-q', 'origin', 'HEAD:refs/heads/main')
    const made = (await r.git('rev-parse', 'HEAD')).trim()
    await r.git('checkout', '-q', 'feature')
    return made
  }
  const base = await push('# Reviewing\n', r.newest)
  await r.git('update-ref', '-d', 'refs/remotes/origin/main')
  const draftFile = () => join(r.at.path, 'REVIEW.md')
  return {
    ...r, base, push, draftFile,
    /** The agent's additions, handed over. */
    added: async () => {
      await writeFile(draftFile(), '# Reviewing\n\n- `src/a.ts`: read it first.\n')
      await callTool('review_create', { id: 'draft', title: 'REVIEW.md', files: [{ path: 'REVIEW.md', status: 'modified' }], findings: [
        { ...strict({ id: 'a', file: 'REVIEW.md', line: 3, severity: 'note', title: 'A reviewer skips a.ts' }, '- `src/a.ts`: read it first.'), message: 'Said in three PRs.', kind: 'improvement' }
      ] }, { cwd: r.at.path })
    },
    start: async () => {
      assert.deepEqual(await r.add(), { workspace: 'review-md-1' })
      r.at.path = join(r.far, 'draft')
      await r.git('clone', '-q', '-b', 'main', join(r.far, 'origin.git'), r.at.path)
    }
  }
}

test('additions start at the REVIEW.md of the default branch, ready only once they are handed over as a review', async () => {
  const { base, start, added, status, state, opened, launches, creates, local, id } = await withReviewMd()
  assert.equal(await local(), true)
  await start()
  assert.deepEqual(creates().map((x) => (x as { baseBranch: string }).baseBranch), [base])
  assert.match((launches()[0] as { prompt: string }).prompt, /^Suggest additions to the REVIEW\.md in this worktree from the person’s own past reviews, and nothing else\. .*init-review-md/)
  await status('working')
  assert.deepEqual([(await state()).draft?.kind, opened()], ['writing', []], 'the file that was there is no draft')
  await added()
  assert.deepEqual(await state(), { draft: { kind: 'ready', project: id, terminalId: 't-draft' }, notice: { project: id } })
  assert.deepEqual(opened(), [{ workspaceId: 'draft-1', path: join('.orca', 'reviews', `draft${REVIEW_EXT}`) }])
})

test('an agent that found too little is told as stopped, and trying again starts from the REVIEW.md of now', async () => {
  const { start, push, base, add, status, state, opened, draftFile, creates, launches } = await withReviewMd()
  await start()
  await status('done')
  const now = Date.now
  cleanups.push(() => { Date.now = now })
  Date.now = () => now() + 61_000
  assert.deepEqual([(await state()).draft?.kind, opened()], ['stopped', []])
  await push('# Reviewing\n\nNewer.\n', base)
  await run(join(draftFile(), '..'), ['fetch', '-q'])
  assert.deepEqual(await add(), { workspace: 'review-md-1' })
  assert.equal(await readFile(draftFile(), 'utf8'), '# Reviewing\n\nNewer.\n')
  assert.deepEqual([creates().length, launches().length], [1, 2])
})

test('additions are over once all are dismissed, or once the default branch has had them', async () => {
  for (const end of ['dismissed', 'merged']) {
    const { start, added, state, push, base, git, draftFile } = await withReviewMd()
    await start()
    await added()
    assert.equal((await state()).draft?.kind, 'ready')
    if (end === 'dismissed') await writeFile(draftFile(), '# Reviewing\n')
    else {
      const merged = await push(await readFile(draftFile(), 'utf8'), base)
      await push('# Reviewing\n\nSomeone went on.\n', merged)
      await git('fetch', '-q', 'origin')
      await git('remote', 'set-head', 'origin', 'main')
    }
    assert.deepEqual(await state(), {}, end)
  }
})

test('without a REVIEW.md on the default branch there is nothing to add to: no worktree, no agent', async () => {
  const { add, creates, launches } = await rig()
  await assert.rejects(add(), /skills\.addNoFile/)
  assert.deepEqual([creates(), launches()], [[], []])
})

test('two presses at once make one worktree at the remote’s default branch and start the chosen agent there, in the background', async () => {
  const { root, git, host, at, newest, draft, launches, creates } = await rig()
  const before = [await git('rev-parse', 'HEAD'), await git('status', '--porcelain')]
  assert.deepEqual(await Promise.all([draft(), draft()]), [{ workspace: 'review-md-1' }, { workspace: 'review-md-1' }])
  assert.deepEqual(creates().map((x) => ({ ...(x as object), projectId: 0 })), [{ projectId: 0, name: 'review-md', baseBranch: newest }])
  assert.deepEqual(launches(), [{ workspaceId: 'draft-1', agent: 'codex', prompt: PROMPT }])
  assert.deepEqual([host.callsOf('workspace.open'), host.callsOf('editor.open'), host.callsOf('terminal.focus')], [[], [], []], 'the review stays in view')
  assert.deepEqual([await git('rev-parse', 'HEAD'), await git('status', '--porcelain')], before, `${root} is untouched`)
  at.agents = [{ terminalId: 't-draft', title: null, agent: 'codex', state: 'working', stateStartedAt: 1 }]
  assert.deepEqual(await draft(), { workspace: 'review-md-1' })
  assert.deepEqual([launches().length, creates().length], [1, 1], 'pressed again while it works')
})

test('a refused launch names the worktree it left, and the next press uses it', async () => {
  const { at, draft, launches, creates } = await rig()
  at.launch = () => { throw hostError('action_failed', 'no terminal') }
  const failed = await draft().then(() => assert.fail('started'), (e: Error) => e.message)
  assert.match(failed, /skills\.draftLeft/)
  assert.equal(paramsOf(failed).workspace, 'review-md-1')
  assert.match(text(failed), /no terminal.*review-md-1/)
  at.launch = () => ({ terminalId: 't-draft' })
  assert.deepEqual(await draft(), { workspace: 'review-md-1' })
  assert.deepEqual([launches().length, creates().length], [2, 1])
})

test('a launch nobody confirmed is not sent again while the agent may be starting', async () => {
  const { at, draft, launches, creates } = await rig()
  at.launch = () => { throw new Error('connection lost') }
  await assert.rejects(draft(), /skills\.draftLeft/)
  await assert.rejects(draft(), /skills\.draftStarting/)
  assert.deepEqual([launches().length, creates().length], [1, 1])
})

test('a REVIEW.md the remote already has, unknown to the clone, starts nothing and says so', async () => {
  const { root, git, rules, draft, launches, creates } = await rig()
  await git('checkout', '-q', '--detach', 'main')
  await writeFile(join(root, 'REVIEW.md'), 'Read a.ts first.')
  await git('add', 'REVIEW.md')
  await git('commit', '-q', '-m', 'docs')
  await git('push', '-q', '-f', 'origin', 'HEAD:refs/heads/main')
  await git('update-ref', '-d', 'refs/remotes/origin/main')
  await git('checkout', '-q', 'feature')
  assert.equal((await rules())?.draftable, true)
  await assert.rejects(draft(), /skills\.draftExists/)
  assert.deepEqual([creates(), launches()], [[], []])
})

test('an open terminal whose agent has not reported gets no second worktree or agent, however long it takes', async () => {
  const { at, draft, launches, creates } = await rig()
  await draft()
  at.terminals = [{ id: 't-draft' }]
  assert.deepEqual(await draft(), { workspace: 'review-md-1' })
  const now = Date.now
  cleanups.push(() => { Date.now = now })
  Date.now = () => now() + 61_000
  await assert.rejects(draft(), /skills\.draftStarting/)
  assert.deepEqual([launches().length, creates().length], [1, 1])
})

test('a closed terminal lets the next press start an agent at once, in the draft’s worktree', async () => {
  const { draft, launches, creates } = await rig()
  await draft()
  assert.deepEqual(await draft(), { workspace: 'review-md-1' })
  assert.deepEqual([launches().length, creates().length], [2, 1])
})

test('a question about the PR made from the draft goes to the draft’s worktree, which has its code', async () => {
  const { worker, far, git, at, draft } = await rig()
  await draft()
  at.path = join(far, 'draft')
  await git('clone', '-q', join(far, 'origin.git'), at.path)
  for (const dir of ['.', at.path]) await git('-C', dir, 'remote', 'set-url', 'origin', 'https://github.com/o/app.git')
  const github = { owner: 'o', repo: 'app', headRef: 'review-md-1' }
  assert.deepEqual(await worker.request('agent.attach', { github, start: false }), { workspace: { id: 'draft-1', name: 'review-md-1' }, next: null })
})

test('a finished draft opens as its review, behind the one in view, and is told until the person goes there', async () => {
  const { host, status, state, draft, write, handOver, opened, seen, id } = await rig()
  await draft()
  await write()
  await status('working')
  assert.deepEqual(await state(), { draft: { kind: 'writing', project: id, terminalId: 't-draft' } })
  assert.deepEqual(opened(), [], 'not while the agent writes')
  await handOver()
  await status('done')
  await until(() => opened().length > 0, 'the draft opens')
  const file = { workspaceId: 'draft-1', path: join('.orca', 'reviews', `draft${REVIEW_EXT}`) }
  const ready = { draft: { kind: 'ready', project: id, terminalId: 't-draft' }, notice: { project: id } }
  assert.deepEqual([await state(), await state()], [ready, ready], 'also in a tab reloaded before the person saw it')
  assert.deepEqual([opened(), host.callsOf('workspace.open')], [[file], []], 'once, and the screen stays')
  await seen(true)
  assert.deepEqual([opened(), host.callsOf('workspace.open')], [[file, file], [{ workspaceId: 'draft-1' }]])
  assert.deepEqual(await state(), { draft: ready.draft }, 'told once')
})

test('a draft handed over as a review opens and is told though its agent goes on working or waits', async () => {
  for (const going of ['working', 'waiting']) {
    const { agent, state, draft, write, handOver, opened, creates, id } = await rig()
    await draft()
    await write()
    agent(going)
    assert.deepEqual([(await state()).draft?.kind, opened()], ['writing', []], 'a bare file may still grow')
    await handOver()
    const ready = { draft: { kind: 'ready', project: id, terminalId: 't-draft' }, notice: { project: id } }
    assert.deepEqual([await state(), await state()], [ready, ready], going)
    assert.deepEqual(opened(), [{ workspaceId: 'draft-1', path: join('.orca', 'reviews', `draft${REVIEW_EXT}`) }], 'once')
    assert.deepEqual([await draft(), creates().length], [{ workspace: 'review-md-1', ready: true }, 1])
  }
})

test('a draft without a review opens as the file itself, and as its review once that comes', async () => {
  const { status, state, draft, write, handOver, opened, seen } = await rig()
  await draft()
  await write()
  await status('done')
  await until(() => opened().length > 0, 'the file opens')
  await handOver()
  await state()
  assert.deepEqual(opened().map((x) => (x as { path: string }).path), ['REVIEW.md', join('.orca', 'reviews', `draft${REVIEW_EXT}`)])
  await seen()
  assert.equal((await state()).notice, undefined, 'put away')
  assert.equal(opened().length, 2)
})

test('after a restart the draft is still known: it opens, is told, and a press makes no second worktree or agent', async () => {
  const { restart, agent, state, draft, write, opened, creates, launches, seen, id } = await rig()
  await draft()
  await write()
  agent()
  await restart()
  await until(() => opened().length > 0, 'one that finished meanwhile opens')
  assert.deepEqual(await state(), { draft: { kind: 'ready', project: id, terminalId: 't-draft' }, notice: { project: id } })
  assert.deepEqual(await draft(), { workspace: 'review-md-1', ready: true })
  await seen()
  await restart()
  assert.equal((await state()).notice, undefined)
  assert.deepEqual([creates().length, launches().length, opened().length], [1, 1, 1])
})

test('while the stored drafts cannot be read a press fails and starts nothing, and the next one finds them', async () => {
  const { host, id, at, draft, restart, creates, launches } = await rig()
  await draft()
  const stored = (host.data() as { storage: Record<string, unknown> }).storage['reviewMd.drafts']
  at.agents = [{ terminalId: 't-draft', title: null, agent: 'codex', state: 'working', stateStartedAt: 1 }]
  let down = true
  host.respond('storage.get', ({ key }: { key: string }) => {
    if (key !== 'reviewMd.drafts') return { value: null }
    if (down) throw new Error('storage unavailable')
    return { value: stored }
  })
  await restart()
  await assert.rejects(draft(), /storage unavailable/)
  down = false
  assert.deepEqual(await draft(), { workspace: 'review-md-1' }, id)
  assert.deepEqual([creates().length, launches().length], [1, 1])
})

test('a draft worktree no storage knows is found by its name, the newest first', async () => {
  const { at, write, draft, state, opened, creates, launches } = await rig()
  at.made = 1
  await write()
  await utimes(join(at.path, 'REVIEW.md'), new Date(1), new Date(1))
  assert.equal((await state()).draft?.kind, 'ready')
  assert.deepEqual(await draft(), { workspace: 'review-md-1', ready: true })
  assert.deepEqual([opened(), creates(), launches()], [[{ workspaceId: 'draft-1', path: 'REVIEW.md' }], [], []])
})

test('an agent that stopped without the file says so, and trying again stays in its worktree', async () => {
  const { at, agent, status, state, draft, creates, launches, id } = await rig()
  await draft()
  agent('waiting')
  assert.deepEqual((await state()).draft, { kind: 'writing', project: id, terminalId: 't-draft', asks: 'codex' })
  await status('done')
  assert.equal((await state()).draft?.starting, true, 'an agent just launched may not work yet')
  const now = Date.now
  cleanups.push(() => { Date.now = now })
  Date.now = () => now() + 61_000
  assert.deepEqual(await state(), { draft: { kind: 'stopped', project: id, terminalId: 't-draft' } })
  assert.deepEqual(await draft(), { workspace: 'review-md-1' })
  agent()
  at.terminals = []
  assert.deepEqual(await state(), { draft: { kind: 'stopped', project: id } }, 'its terminal closed: no way there')
  assert.deepEqual([creates().length, launches().length], [1, 2])
})

test('a draft is forgotten once its worktree is gone or the default branch has a REVIEW.md', async () => {
  for (const end of ['gone', 'merged']) {
    const { at, git, host, state, draft, write, status } = await rig()
    await draft()
    await write()
    await status('done')
    assert.equal((await state()).draft?.kind, 'ready')
    if (end === 'gone') at.made = 0
    else {
      await git('-C', at.path, 'add', 'REVIEW.md')
      await git('-C', at.path, 'commit', '-q', '-m', 'docs')
      await git('-C', at.path, 'push', '-q', 'origin', 'HEAD:main')
      await git('fetch', '-q', 'origin')
      await git('remote', 'set-head', 'origin', 'main')
    }
    assert.deepEqual(await state(), {}, end)
    await until(() => JSON.stringify((host.data() as { storage: Record<string, unknown> }).storage['reviewMd.drafts']) === '[]', 'the record goes')
  }
})

test('a suggestion put away stays away after a restart, in that repository only, and its draft goes on', async () => {
  const { host, at, id, state, putAway, restart, draft, agent } = await rig()
  const storage = () => (host.data() as { storage: Record<string, unknown> }).storage['reviewMd.away']
  assert.deepEqual(await putAway(), { away: true })
  await restart()
  assert.deepEqual(await state(), { away: true })
  await draft()
  agent('working')
  assert.deepEqual(await state(), { draft: { kind: 'writing', project: id, terminalId: 't-draft' }, away: true })
  assert.deepEqual(storage(), [id])
  // The same tab once its worktree belongs to another project.
  at.project = 'other'
  assert.deepEqual(await state(), {})
  await putAway()
  assert.deepEqual(storage(), [id, 'other'])
})

test('a suggestion that could not be put away is still there', async () => {
  const { host, state, putAway } = await rig()
  host.respond('storage.set', () => { throw new Error('storage unavailable') })
  await assert.rejects(putAway(), /storage unavailable/)
  assert.deepEqual(await state(), {})
})
