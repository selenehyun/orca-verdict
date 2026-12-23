// "REVIEW.md 초안 만들기": when the row may show, and what a press does, over real git repositories and a fake host.
import { MCP_NAME, REVIEW_EXT } from './build.mjs'
import type { OrcaWorkerApi } from 'orca/worker'
import { afterEach, assert, hostError, mountWorker, test } from 'orca/testing'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { paramsOf, text } from './i18n'
import { reviewMdProject } from './pr-local'
import { makeRepo, tagsOf, usedVerdictHost as mockHost } from './test-repo'
import * as main from './worker'

const PROMPT = 'Draft a REVIEW.md for the repository in this worktree. Verdict made the worktree for this, from the default branch. ' +
  `Call the ${MCP_NAME} MCP tool review_guide with { topic: "init-review-md" } and follow the skill it returns. If you do not have that tool, stop and tell the person. ` +
  'Show the person the draft. Commit, push or open a pull request only when the person asks for it.'

const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo()
})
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
  const at = { launch: () => ({ terminalId: 't-draft' }) as unknown, agents: [] as object[], terminals: [] as object[], made: 0, path: '' }
  const row = (id: string, name: string, path: string, projectId: string | null) => ({ id, kind: 'worktree', name, path, branch: name, hostId: 'local', projectId })
  const host = mockHost({ settings: { fixAgent: 'codex' }, results: {
    'workspace.list': () => ({ workspaces: [...Array.from({ length: at.made }, (_, i) => row(`draft-${i + 1}`, `review-md-${i + 1}`, at.path || `/w/${i + 1}`, id)), row('reviewed', 'feature', root, project && id)], truncated: false }),
    'project.list': { projects: project ? [{ id, name: 'app', kind: 'git', hostId: 'local', path: root, hidden: false, ...project }] : [], truncated: false },
    'workspace.create': () => ({ workspaceId: `draft-${++at.made}` }),
    'agents.list': ({ workspaceId }: { workspaceId: string }) => ({ agents: workspaceId.startsWith('draft') ? at.agents : [] }),
    'agent.launch': () => at.launch(),
    'terminal.list': () => ({ terminals: at.terminals, truncated: false })
  } })
  const worker = await mountWorker(main, { host })
  cleanups.push(() => worker.deactivate())
  const file = join(root, '.orca', 'reviews', `t${REVIEW_EXT}`)
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  await writeFile(file, JSON.stringify({ version: 4, id: 't', title: 'T', files: [{ path: 'src/a.ts', hunks: [] }], findings: [] }))
  await worker.request('review.bind', { title: 'T', findingIds: [], id: 't', tags: await tagsOf(file) })
  return {
    worker, far, root, git, host, at, newest,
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

test('a question about a PR never goes to the agent that drafts a REVIEW.md', async () => {
  const { worker, far, git, at, draft } = await rig()
  await draft()
  at.path = join(far, 'draft')
  await git('clone', '-q', join(far, 'origin.git'), at.path)
  at.agents = [{ terminalId: 't-draft', title: null, agent: 'codex', state: 'working', stateStartedAt: 1 }]
  for (const dir of ['.', at.path]) await git('-C', dir, 'remote', 'set-url', 'origin', 'https://github.com/o/app.git')
  const github = { owner: 'o', repo: 'app', number: 7, headRef: 'other' }
  assert.deepEqual(await worker.request('agent.attach', { github, start: false }), { workspace: { id: 'reviewed', name: 'feature' } })
})
