// Edits approved from a PR question card (gh.changePrepare, gh.changeApply), against a real git repo, a fake gh and a host
// that types only into the focused workspace, as Orca does.
import { REVIEW_EXT } from './build.mjs'
import { assert, hostError, mountWorker, test } from 'orca/testing'
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordSession, repliesDir, sessionsDir, writeReply } from './ask-reply'
import { callTool } from '../mcp/tools'
import { parseReview, serializeReview } from './format'
import { forgetSnapshots } from './handoff'
import { ends, usedVerdictHost as mockHost, makeRepo, tagsOf, until } from './test-repo'
import * as main from './worker'

type Any = Record<string, any>
type Agent = { terminalId: string; title: string; agent: string; state: string; stateStartedAt: number }
const agent = (terminalId: string, state = 'done', stateStartedAt = 1): Agent => ({ terminalId, title: 'Codex', agent: 'codex', state, stateStartedAt })
const PLAN = { changes: ['Keep the discount in one place'], commit: true, push: true }
const DAY = 24 * 3600_000
const refused = (work: Promise<unknown>, code: string) => assert.rejects(work, new RegExp(code))

/** `checkout` is the PR's worktree (made by the approval unless `existing`), `base` the project's own one, `home` where the review is open and the focus stays. */
async function rig(opt: { existing?: boolean; cross?: boolean; made?: string; agents?: Agent[]; gh?: Any; storage?: Any; results?: Any }, body: (x: Any) => Promise<void>) {
  const { root, git } = await makeRepo()
  const dirs = await Promise.all(['home', 'base', 'bin'].map(async (name) => realpath(await mkdtemp(join(tmpdir(), `verdict-change-${name}-`)))))
  const [source, base, bin] = dirs as [string, string, string]
  const sha = async (ref: string) => (await git('rev-parse', ref)).trim()
  const headSha = await sha('HEAD'), baseSha = await sha('main')
  const state: Any = { perms: { 'o/app': true, 'author/fork': true }, branchSha: headSha, pr: headSha, ...opt.gh }
  const stateFile = join(bin, 'state.json')
  const gh = (change: Any) => writeFile(stateFile, JSON.stringify(Object.assign(state, change)))
  await gh({})
  const url = 'https://github.com/o/app/pull/3'
  await writeFile(join(bin, 'gh'), `#!${process.execPath}
const st = JSON.parse(require('fs').readFileSync(${JSON.stringify(stateFile)})), args = process.argv.slice(2), last = args.at(-1)
const out = (o, code = 0) => { process.stdout.write(typeof o === 'string' ? o : JSON.stringify(o)); process.exitCode = code }
const api = (body, code = 200) => out((args.includes('-i') || args.includes('--include') ? 'HTTP/2.0 ' + code + ' OK\\r\\ncontent-type: application/json\\r\\n\\r\\n' : '') + JSON.stringify(body), code === 200 ? 0 : 1)
const path = args.find((a) => a.startsWith('repos/'))
const none = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
if (args[0] === 'config') out('reviewer')
else if (args[1] === 'checkout') out('')
else if (args[0] === 'pr' && last.startsWith('title,') && st.lookup && require('fs').realpathSync(process.cwd()) !== st.lookup) out('Unexpected lookup folder', 1)
else if (args[0] === 'pr') out(last.startsWith('title,') ? { title: 'T', state: 'OPEN', headRefName: 'feature', isCrossRepository: ${!!opt.cross}, maintainerCanModify: !st.noEdits, headRepository: { name: '${opt.cross ? 'fork' : 'app'}' }, headRepositoryOwner: { login: '${opt.cross ? 'author' : 'o'}' } } : [{ url: '${url}', state: 'OPEN' }])
else if (path?.includes('/branches/')) api({ protected: !!st.protected, commit: { sha: st.branchSha } })
else if (path) st.permFail ? api({ message: 'x' }, 500) : api({ permissions: { push: !!st.perms[path.slice(6)] } })
else api({ data: { viewer: { login: 'reviewer' }, repository: { pullRequest: { id: 'PR', number: 3, title: 'T', url: '${url}', state: 'OPEN', headRefName: 'feature', baseRefOid: '${baseSha}', headRefOid: st.pr, reviews: none, reviewThreads: none, files: none } } } })
`)
  await chmod(join(bin, 'gh'), 0o755)
  await writeFile(join(bin, 'git'), '#!/bin/sh\nif [ "$1" = fetch ]; then while [ -e "$0.stuck" ]; do sleep 0.1; done; exit 0; fi\nexec /usr/bin/git "$@"\n', { mode: 0o755 })
  await writeFile(join(bin, 'ssh'), '#!/bin/sh\necho "hostname $2"\n', { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('config', 'branch.feature.remote', 'origin')
  await git('config', 'branch.feature.merge', 'refs/heads/feature')
  await git('update-ref', 'refs/remotes/origin/feature', headSha)
  await git('update-ref', 'refs/verdict/pull/origin/3/head', headSha)
  await git('-C', base, 'init', '-q', '-b', 'main')
  await git('-C', base, 'remote', 'add', 'origin', 'https://github.com/o/app.git')
  const github = { owner: 'o', repo: 'app', number: 3, url, headSha, baseSha }
  await mkdir(join(source, '.orca', 'reviews'), { recursive: true })
  const file = join(source, '.orca', 'reviews', `round${REVIEW_EXT}`)
  const sample = parseReview(await readFile(fileURLToPath(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url)), 'utf8'))
  assert.ok(sample.ok)
  const review = { ...sample.review, id: 'approval-round', github }
  await writeFile(file, serializeReview(review))
  const checkout = { id: 'checkout', kind: 'worktree', name: 'feature', path: root, branch: opt.made ?? 'feature', hostId: 'local', projectId: 'project' }
  const project = { ...checkout, id: 'base', name: 'App', path: base, branch: 'main' }
  const home = { ...checkout, id: 'home', name: 'Home', path: source, branch: 'main', projectId: 'other' }
  const terminals = (opt.agents ?? []).map((a) => a.terminalId)
  const x: Any = {
    root, git, bin, sha, headSha, gh, review, file, created: !!opt.existing, focus: 'home', typed: [], launches: [],
    agents: { checkout: opt.agents ?? [], base: [agent('t-base')], home: [] }, open: { checkout: terminals, base: ['t-base'], home: [] }
  }
  const host = x.host = mockHost({ storage: opt.storage, results: {
    'project.list': { projects: [{ id: 'project', kind: 'git', name: 'App', path: root, hostId: 'local' }], truncated: false },
    'workspace.list': () => (x.onList?.(), { workspaces: x.created ? [home, project, checkout] : [home, project], truncated: false }),
    'workspace.readContext': () => ({ workspaceId: x.focus, branch: 'main', displayName: 'Home', terminals: [] }),
    'workspace.create': async (input: Any) => {
      assert.equal(input.open, false)
      await x.creating
      x.created = true
      return { workspaceId: 'checkout' }
    },
    'workspace.open': ({ workspaceId }: Any) => {
      x.focus = workspaceId
      return { opened: true }
    },
    'editor.open': () => assert.fail('the review stays in its tab'),
    'agents.list': ({ workspaceId }: Any) => ({ agents: x.agents[workspaceId] }),
    'agent.listSessions': { sessions: [], truncated: false },
    'terminal.list': ({ workspaceId }: Any) => ({ terminals: x.open[workspaceId].map((id: string) => ({ id })), truncated: false }),
    'terminal.sendText': ({ terminalId, text }: Any) => {
      if (!x.open[x.focus].includes(terminalId)) throw new Error('terminal is outside the active worktree')
      x.typed.push({ terminalId, text })
      return { accepted: true }
    },
    'agent.launch': (input: Any) => {
      if (x.refuse) throw Object.assign(new Error('refused'), { code: 'unavailable' })
      x.launches.push(input)
      if (x.lost) throw new Error('transport interrupted')
      x.open[input.workspaceId].push('t-work')
      return { terminalId: 't-work' }
    },
    ...opt.results
  } })
  let worker = await mountWorker(main, { host })
  x.request = (name: string, input: Any) => (worker.request as any)(name, { verdictFrame: 'frame-one', ...input })
  x.bind = async (verdictFrame = 'frame-one') => x.request('review.bind', { verdictFrame, id: review.id, title: review.title, findingIds: review.findings.map((f) => f.id), tags: await tagsOf(file) })
  x.load = async (verdictFrame = 'frame-one') => {
    await x.bind(verdictFrame)
    x.loaded = await x.request('gh.load', { verdictFrame, github, review: review.id })
    return x.loaded.key
  }
  x.restart = async (load = true) => {
    await worker.deactivate()
    forgetSnapshots((key) => key.startsWith('gh-view:')) // a new worker process has none
    worker = await mountWorker(main, { host })
    if (load) x.key = await x.load()
    else await x.bind()
  }
  x.answer = async (proposal = PLAN) => {
    const id = `q-${crypto.randomUUID()}`
    await writeReply(homedir(), id, { text: 'I can do that.', at: new Date().toISOString(), proposal })
    return id
  }
  x.prepare = (id: string, proposal = PLAN, more: Any = {}) => x.request('gh.changePrepare', { key: x.key, id, head: headSha, proposal, ...more })
  x.apply = (token: string, more: Any = {}) => x.request('gh.changeApply', { token, projectId: 'project', choice: { id: 'codex' }, context: 'Thread', ...more })
  x.ask = () => x.request('agent.ask', { github: { owner: 'o', repo: 'app', headRef: 'feature', number: 3 }, prompt: 'Why this name?' })
  x.view = (at: number, questions: Any[], drafts: string[][] = []) =>
    x.request('gh.view', { key: x.key, review: review.id, at: Date.now() + at, view: { resolved: [], picker: false, drafts, questions } })
  x.logs = () => worker.logs
  x.records = async (prefix: string) => Object.keys(host.data().storage).filter((key) => key.startsWith(prefix)).sort()
  try {
    x.key = await x.load()
    await body(x)
  } finally {
    await worker.deactivate()
    process.env.PATH = path
    await Promise.all([root, ...dirs].map((dir) => rm(dir, { recursive: true, force: true, maxRetries: 5 })))
  }
}
const card = (id: string, proposal?: Any) => ({ review: { id: 'approval-round' }, path: 'src/a.ts', title: 'a', context: 'c', turns: [{ id, q: 'q', since: 1, ...(proposal ? { proposal } : {}) }] })

test('approval starts a new agent beside an idle one, and the focus stays', () => rig({ existing: true, agents: [agent('t-idle')] }, async (x) => {
  await x.gh({ lookup: dirname(dirname(dirname(x.file))) })
  const target = await x.prepare(await x.answer())
  assert.equal(target.busy, undefined)
  const sent = await x.apply(target.token)
  assert.deepEqual([sent.state, sent.terminalId, sent.workspaceId, sent.created], ['sent', 't-work', 'checkout', undefined])
  assert.deepEqual([x.launches.length, x.typed.length, x.focus], [1, 0, 'home'])
}))
test('approval without a worktree makes one in the background and leaves the review where it is', () => rig({ existing: false }, async (x) => {
  await x.gh({ lookup: dirname(dirname(dirname(x.file))) })
  const target = await x.prepare(await x.answer())
  assert.equal(target.existing, undefined)
  const sent = await x.apply(target.token)
  assert.deepEqual([sent.state, sent.created, x.launches[0].workspaceId, x.focus], ['sent', true, 'checkout', 'home'])
  assert.equal(await readFile(x.file, 'utf8'), serializeReview(x.review))
  assert.deepEqual(await readdir(join(x.root, '.orca', 'reviews')).catch(() => []), [])
}))
test('a fetch still going when the time of the press is over: no worktree, and the next press goes through', () => rig({}, async (x) => {
  const { token } = await x.prepare(await x.answer())
  const now = Date.now
  await writeFile(join(x.bin, 'git.stuck'), '')
  x.onList = () => { Date.now = () => now() + 99_500 }
  try {
    await refused(ends(x.apply(token)), 'gh.fetching')
  } finally {
    Date.now = now
    x.onList = undefined
  }
  assert.equal(x.created, false)
  await rm(join(x.bin, 'git.stuck'))
  assert.equal((await x.apply(token)).state, 'sent')
}))
for (const state of ['working', 'blocked'])
  test(`an agent that is ${state} in the PR workspace holds approval until it is done`, () => rig({ existing: true, agents: [agent('t-idle'), agent('t-busy', state)] }, async (x) => {
    const id = await x.answer()
    const target = await x.prepare(id)
    assert.equal(target.busy, 'codex')
    await refused(x.apply(target.token), 'ask.changeBusy')
    assert.equal(x.launches.length, 0)
    x.agents.checkout = [agent('t-busy')]
    const free = await x.prepare(id)
    assert.equal(free.busy, undefined)
    assert.equal((await x.apply(free.token)).state, 'sent')
  }))
test('an agent that starts to work after the card was shown stops the launch', () => rig({ existing: true, agents: [agent('t-idle')] }, async (x) => {
  const { token } = await x.prepare(await x.answer())
  x.agents.checkout = [agent('t-idle', 'working')]
  await refused(x.apply(token), 'ask.changeBusy')
  assert.equal(x.launches.length, 0)
}))
test('a second approval waits while the first agent is still starting', () => rig({ existing: true }, async (x) => {
  const first = await x.prepare(await x.answer()), second = await x.prepare(await x.answer())
  await x.apply(first.token)
  await refused(x.apply(second.token), 'ask.changeBusy')
  assert.equal(x.launches.length, 1)
}))
test('questions pass over the working agent and the worktree made for it', () => rig({}, async (x) => {
  await x.apply((await x.prepare(await x.answer())).token)
  x.agents.checkout = [agent('t-work', 'done', 9)]
  await x.git('-C', dirname(dirname(dirname(x.file))), 'init', '-q')
  await x.git('-C', dirname(dirname(dirname(x.file))), 'commit', '-q', '--allow-empty', '-m', 'home')
  // Neither the agent beside the project's main folder: that one is no checkout of the PR.
  assert.equal((await x.ask()).path, 'launch')
  assert.deepEqual([x.typed, x.launches.map((l: Any) => l.workspaceId)], [[], ['checkout', 'home']])
}))
test('questions in the PR workspace stay with the agent that answers them', () => rig({ existing: true, agents: [agent('t-idle')] }, async (x) => {
  await x.apply((await x.prepare(await x.answer())).token)
  x.agents.checkout = [agent('t-idle'), agent('t-work', 'done', 9)]
  assert.equal((await x.ask()).terminalId, 't-idle')
}))

test('local commits a push would include are shown first; a new one needs another look', () => rig({ existing: true }, async (x) => {
  await x.git('commit', '-q', '--allow-empty', '-m', 'Approved before')
  const id = await x.answer()
  const target = await x.prepare(id)
  assert.equal(target.existing.ahead, 1)
  assert.match(target.existing.commits[0], /^[0-9a-f]+ Approved before$/)
  await x.git('commit', '-q', '--allow-empty', '-m', 'Not shown')
  await refused(x.apply(target.token), 'ask.changeAgain')
  assert.equal(x.launches.length, 0)
  assert.equal((await x.apply((await x.prepare(id)).token)).state, 'sent')
  assert.match(x.launches[0].prompt, /approved pushing the 2 local commits/)
  assert.match(x.launches[0].prompt, /githubReply/)
}))
test('a workspace behind the PR is said to be behind and stays as it is', () => rig({ existing: true }, async (x) => {
  await x.git('reset', '-q', '--hard', 'main')
  await refused(x.prepare(await x.answer()), 'ask.changeBehind')
  assert.equal(await x.sha('HEAD'), await x.sha('main'))
}))
test('uncommitted changes are shown and kept out of the commit', () => rig({ existing: true }, async (x) => {
  assert.equal((await x.prepare(await x.answer())).existing.dirty, undefined)
  await writeFile(join(x.root, 'src/a.ts'), 'mine\n')
  const target = await x.prepare(await x.answer())
  assert.equal(target.existing.dirty, true)
  await x.apply(target.token)
  assert.match(x.launches[0].prompt, /do not commit, discard or stash them/)
}))

test('a posted draft and a closed card stay gone after a restart', () => rig({ existing: true }, async (x) => {
  await x.view(1, [card('q-1', PLAN), card('q-2')], [['reply:1', 'posted later']])
  await x.restart()
  assert.deepEqual([x.loaded.view.drafts, x.loaded.view.questions.map((q: Any) => q.turns[0].id)], [[], ['q-1']])
  await x.view(2, [])
  await x.restart()
  assert.equal(x.loaded.view, undefined)
  assert.deepEqual(await x.records('change-desk:'), [])
}))
test('a question on its way is not in the copy that outlives the worker, which could never say how it ended', () => rig({ existing: true }, async (x) => {
  const asked = card('q-1', PLAN)
  asked.turns.push({ id: 'q-2', q: 'and then?', since: 2 })
  await x.request('gh.view', { key: x.key, review: 'approval-round', at: Date.now(), view: { resolved: [], picker: false, drafts: [], questions: [asked, card('q-3')], sending: [{ id: 'q-2', key: 'ask:q-1', text: 'and then?' }] } })
  await x.restart()
  assert.deepEqual(x.loaded.view.questions.map((q: Any) => q.turns.map((turn: Any) => turn.id)), [['q-1']])
}))
test('questions are kept without a load of the PR, and the next load has them beside its own boxes', () => rig({ existing: true }, async (x) => {
  const ask = { id: 'q-2', key: 'q:src/a.ts:RIGHT-1', text: 'why?' }
  const keep = (at: number, view: Any, key?: string) => x.request('gh.view', { ...(key ? { key } : {}), review: 'approval-round', at: Date.now() + at, view: { resolved: [], picker: false, drafts: [], ...view } })
  await keep(1, { resolved: ['T'], drafts: [['reply:1', 'my reply'], ['ask:T', 'old']], questions: [card('q-1')] }, x.key)
  assert.deepEqual((await x.request('gh.asks', { review: 'approval-round' })).view.drafts, [['ask:T', 'old']])
  assert.deepEqual(await keep(2, { questions: [card('q-1'), card('q-2')], sending: [ask], failed: [['ask:T', 'why not']] }), { ok: true })
  await x.load()
  const { view } = x.loaded
  assert.deepEqual([view.resolved, view.drafts, view.questions.length, view.sending, view.failed], [['T'], [['reply:1', 'my reply']], 2, [ask], [['ask:T', 'why not']]])
  // The page of that load keeps them with it again.
  await keep(3, { questions: [card('q-1')] }, x.key)
  await x.load()
  assert.deepEqual([x.loaded.view.questions.length, x.loaded.view.sending], [1, undefined])
}))
test('a view with a large selection is kept, and one too large says it was not', () => rig({ existing: true }, async (x) => {
  const keep = (at: number, size: number) => x.request('gh.view', { key: x.key, review: 'approval-round', at: Date.now() + at, view: { resolved: [], picker: false, drafts: [], questions: [{ ...card('q-1'), selection: { code: 'x'.repeat(size) } }] } })
  assert.deepEqual(await keep(1, 45_000 * 2), { ok: true })
  await x.load()
  assert.equal(x.loaded.view.questions[0].selection.code.length, 90_000)
  assert.deepEqual(await keep(2, 1_000_000), { ok: false })
}))
test('a long reply being written crosses to the worker in pieces and comes back whole', () => rig({ existing: true }, async (x) => {
  const names: string[] = []
  ;(globalThis as Any).orca = { plugin: { request: (name: string, input: Any) => (names.push(name), x.request(name, { ...input, verdictFrame: 'frame-one' })) } }
  const { sent, whole } = await import('../editor/pending')
  for (const [size, letter] of [[47_900, 'x'], [48_001, 'x'], [60_000, 'x'], [60_000, '한']] as const) {
    const body = letter.repeat(size)
    names.length = 0
    assert.deepEqual(await sent('gh.view', { key: x.key, review: 'approval-round', at: Date.now(), view: { resolved: [], picker: false, drafts: [['reply:1', body]] } }), { ok: true })
    assert.ok(names.filter((name) => name === 'upload.part').length > 1, `${size}: ${names}`)
    const { view } = await whole('gh.load', { github: x.review.github, review: 'approval-round' })
    assert.equal(view!.drafts[0]![1] === body, true, `${size} ${letter}: ${view!.drafts[0]![1].length}`)
  }
}))
test('a kept view never makes an answer too big for Orca, and one Orca does not store for later is kept all the same', () => rig({ existing: true, results: { 'storage.set': ({ value }: Any) => { if (JSON.stringify(value).length > 262_144) throw new Error('value too large'); return { ok: true } } } }, async (x) => {
  const LIMIT = 1_048_576 // Orca refuses a worker's answer over it
  const wire = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length
  const code = '한'.repeat(390_000)
  assert.deepEqual(await x.request('gh.view', { key: x.key, review: 'approval-round', at: Date.now(), view: { resolved: [], picker: false, drafts: [], questions: [{ ...card('q-1', PLAN), selection: { code } }] } }), { ok: true })
  for (const name of ['gh.load', 'gh.asks']) {
    let got = await x.request(name, { github: x.review.github, review: 'approval-round' })
    assert.ok(wire(got) < LIMIT, `${name}: ${wire(got)} bytes`)
    let text = ''
    for (let offset: number | undefined = 0; offset !== undefined; ) {
      const part: Any = await x.request('answer.part', { token: got.parts, offset })
      assert.ok(wire(part) < LIMIT)
      text += part.text
      offset = part.next
    }
    got = JSON.parse(text)
    assert.equal(got.view.questions[0].selection.code === code, true)
  }
}))
test('a page whose load a restarted worker does not know keeps its question, and the next load has it', () => rig({ existing: true }, async (x) => {
  await x.restart(false)
  assert.deepEqual(await x.view(1, [card('q-1')], [['q:src/a.ts:RIGHT-1', 'why?']]), { ok: true })
  await x.load()
  assert.deepEqual([x.loaded.view.questions[0].turns[0].id, x.loaded.view.drafts], ['q-1', [['q:src/a.ts:RIGHT-1', 'why?']]])
}))
test('a proposal stays after a restart, though the page saved its questions before the PR was read', () => rig({ existing: true }, async (x) => {
  const ids = () => x.loaded.view.questions.map((q: Any) => q.turns[0].id)
  await x.view(1, [card('q-1', PLAN)])
  await x.restart(false)
  await x.request('gh.view', { review: 'approval-round', at: Date.now() + 2, view: { resolved: [], picker: false, drafts: [], questions: [card('q-2')] } })
  x.key = await x.load()
  assert.deepEqual(ids(), ['q-1', 'q-2'])
  await x.view(3, x.loaded.view.questions)
  await x.restart()
  assert.deepEqual(ids(), ['q-1'])
}))
test('a page that read the PR before its file was known keeps its questions, beside the cards it never had', () => rig({ existing: true }, async (x) => {
  await x.view(1, [card('q-1', PLAN)])
  const early = { verdictFrame: 'frame-two' }
  const { key } = await x.request('gh.load', { ...early, github: x.review.github, review: 'approval-round' })
  await x.bind('frame-two')
  assert.deepEqual(await x.request('gh.view', { ...early, key, review: 'approval-round', at: Date.now() + 2, view: { resolved: [], picker: false, drafts: [], questions: [card('q-2')] } }), { ok: true })
  await x.load()
  assert.deepEqual(x.loaded.view.questions.map((q: Any) => q.turns[0].id), ['q-1', 'q-2'])
}))
test('records go after 30 days, a sent one only once its proposal is refused', () => {
  const at = Date.now()
  const sent = (days: number) => ({ state: 'sent', workId: 'work-1', workspaceId: 'gone', workspace: 'w', agent: 'codex', since: at - days * DAY })
  const storage = { 'change-send:old': sent(31), 'change-send:new': sent(29), 'change-desk:old': { at: at - 31 * DAY, questions: [] }, 'change-desk:new': { at: at - 29 * DAY, questions: [] } }
  return rig({ existing: true, storage }, async (x) => {
    await until(async () => (await x.records('change-')).length === 2, 'old records removed')
    assert.deepEqual(await x.records('change-'), ['change-desk:new', 'change-send:new'])
    await writeReply(homedir(), 'q-old', { text: 'ok', at: new Date(at - 30 * DAY - 1000).toISOString(), proposal: PLAN })
    await refused(x.prepare('q-old'), 'ask.changeExpired')
  })
})
test('a proposal and a result 29 days old outlive a restart', () => rig({ existing: true }, async (x) => {
  const at = new Date(Date.now() - 29 * DAY), old = new Date(Date.now() - 31 * DAY)
  await writeReply(homedir(), 'q-month', { text: 'ok', at: at.toISOString(), proposal: PLAN })
  await writeReply(homedir(), 'work-month', { text: 'Done', at: at.toISOString() })
  for (const id of ['q-month', 'work-month']) await utimes(join(repliesDir(homedir()), `${id}.json`), at, at)
  await recordSession(homedir(), 'swept-last', [])
  const last = join(sessionsDir(homedir()), 'swept-last.json')
  await utimes(last, old, old)
  await x.restart()
  await until(() => stat(last).then(() => false, () => true), 'the sweep is past the replies')
  assert.ok((await x.prepare('q-month')).token)
  assert.equal((await x.request('ask.replies', { ids: ['work-month'] })).replies['work-month'].text, 'Done')
}))
test('a store that refuses the record sends nothing and says so', () => rig({ existing: true }, async (x) => {
  const { token } = await x.prepare(await x.answer())
  x.host.respond('storage.set', () => { throw hostError('storage_full', 'the store is full') })
  await refused(x.apply(token), 'ask.changeNotSaved')
  await refused(x.request('gh.changeCancel', { token }), 'ask.changeNotSaved')
  assert.deepEqual([x.launches.length, await x.records('change-send:')], [0, []])
  assert.match(x.logs().join('\n'), /the store is full/, 'the log keeps the raw error')
}))

test('a PR whose branch name is taken here is pushed from pr-<n>', () => rig({ cross: true, made: 'pr-3' }, async (x) => {
  const target = await x.prepare(await x.answer())
  await x.git('checkout', '-q', '-b', 'pr-3')
  assert.equal((await x.apply(target.token)).state, 'sent')
  assert.match(x.launches[0].prompt, /"https:\/\/github.com\/author\/fork.git" "HEAD:refs\/heads\/feature"/)
}))
for (const [name, gh, cross, repo] of [
  ['own repository', {}, false, 'o/app'], ['fork with maintainer edits', { perms: { 'o/app': true } }, true, 'author/fork'], ['fork without maintainer edits', { perms: { 'o/app': true }, noEdits: true }, true, undefined],
  ['no rights', { perms: {} }, true, undefined],
  ['rights unreadable', { permFail: true }, false, undefined], ['protected branch', { protected: true }, false, undefined], ['branch elsewhere', { branchSha: 'a'.repeat(40) }, false, undefined]
] as [string, Any, boolean, string | undefined][])
  test(`push target: ${name}`, () => rig({ existing: true, cross, gh }, async (x) => {
    const target = await x.prepare(await x.answer())
    assert.deepEqual([target.push, target.branch], [repo, 'feature'])
    const sent = await x.apply(target.token)
    assert.deepEqual([sent.push, sent.branch], [repo, 'feature'], 'the card at work says where it goes')
    const { prompt } = x.launches[0]
    if (repo) return assert.ok(prompt.includes(`git push "https://github.com/${repo}.git" "HEAD:refs/heads/feature"`), prompt)
    assert.match(prompt, /Commit locally only/)
    assert.ok(!prompt.includes('git push'))
  }))
test('push rights lost before sending need another approval', () => rig({ existing: true }, async (x) => {
  const id = await x.answer()
  const { token } = await x.prepare(id)
  await x.gh({ permFail: true })
  await refused(x.apply(token), 'ask.changeAgain')
  assert.equal(x.launches.length, 0)
  assert.equal((await x.prepare(id)).push, undefined)
}))

test('a replaced proposal is shown again, never sent', () => rig({ existing: true }, async (x) => {
  const id = await x.answer()
  const { token } = await x.prepare(id)
  const proposal = { ...PLAN, changes: ['Something else'] }
  await writeReply(homedir(), id, { text: 'New', at: new Date().toISOString(), proposal, githubReply: 'I will do something else.' })
  await refused(x.apply(token), 'ask.changeAgain')
  assert.deepEqual(await x.prepare(id), { replacement: { text: 'New', proposal, githubReply: 'I will do something else.' } })
  // From a session whose tool has no githubReply: the reply ends its text.
  await writeReply(homedir(), id, { text: 'Newer\n\n````github-reply\nI will.\n````', at: new Date().toISOString(), proposal })
  assert.deepEqual(await x.prepare(id, PLAN, { suggest: true }), { replacement: { text: 'Newer', proposal, githubReply: 'I will.' } })
  assert.equal(x.launches.length, 0)
}))
test('a moved PR head stops the approval', () => rig({ existing: true }, async (x) => {
  const id = await x.answer()
  const { token } = await x.prepare(id)
  await x.gh({ pr: 'f'.repeat(40) })
  await refused(x.apply(token), 'ask.changeHead')
  await refused(x.prepare(id), 'ask.changeHead')
  assert.equal(x.launches.length, 0)
}))
test('two tabs and a double press send once', () => rig({ existing: true }, async (x) => {
  const other = { verdictFrame: 'frame-two' }
  const key = await x.load('frame-two')
  const id = await x.answer()
  const a = await x.prepare(id), b = await x.prepare(id, PLAN, { ...other, key })
  await Promise.allSettled([x.apply(a.token), x.apply(b.token, other), x.apply(a.token)])
  await Promise.allSettled([x.apply(a.token), x.apply(b.token, other)])
  assert.equal(x.launches.length, 1)
}))
test('a cancel in one tab holds in the other', () => rig({ existing: true }, async (x) => {
  const other = { verdictFrame: 'frame-two' }
  const key = await x.load('frame-two')
  const id = await x.answer()
  const a = await x.prepare(id), b = await x.prepare(id, PLAN, { ...other, key })
  assert.equal((await x.request('gh.changeCancel', { ...other, token: b.token })).state, 'cancelled')
  assert.equal((await x.apply(a.token)).state, 'cancelled')
  assert.equal(x.launches.length, 0)
}))
test('a card that lost sight of its approval sees how far it is', () => rig({}, async (x) => {
  let go = () => {}
  x.creating = new Promise<void>((resolve) => (go = resolve))
  const id = await x.answer()
  const { token } = await x.prepare(id)
  const sending = x.apply(token)
  await until(() => x.host.callsOf('workspace.create').length === 1, 'the worktree is being made')
  const seen = x.prepare(id) // the test worker answers only once every host call is done
  go()
  assert.deepEqual(await seen, { step: 'create' })
  const delivery = await sending
  assert.deepEqual(await x.prepare(id), { delivery })
}))
test('a refused launch can be tried again in the same worktree', () => rig({}, async (x) => {
  const { token } = await x.prepare(await x.answer())
  x.refuse = true
  await refused(x.apply(token), 'refused')
  assert.deepEqual(await x.records('change-send:'), [])
  x.refuse = false
  assert.equal((await x.apply(token)).created, true)
  assert.deepEqual([x.host.callsOf('workspace.create').length, x.launches.length], [1, 1])
}))
for (const lost of [false, true])
  test(`${lost ? 'an unconfirmed' : 'a confirmed'} launch is found again after a restart and never sent twice`, () => rig({ existing: true }, async (x) => {
    const id = await x.answer()
    const { token } = await x.prepare(id)
    x.lost = lost
    const delivery = await x.apply(token)
    assert.equal(delivery.state, lost ? 'sending' : 'sent')
    await x.restart()
    assert.deepEqual(await x.prepare(id), { delivery })
    assert.equal(x.launches.length, 1)
  }))
test('a long thread is read by its change id alone', () => rig({ existing: true }, async (x) => {
  const context = 'Long thread '.repeat(500)
  const { workId } = await x.apply((await x.prepare(await x.answer())).token, { context })
  assert.ok(x.launches[0].prompt.length <= 4096)
  const read = await callTool('review_get_decisions', { changeId: workId }, { cwd: x.root }) as Any
  assert.deepEqual(Object.keys(read), ['changeRequest'])
  assert.equal(JSON.parse(read.changeRequest).context, context)
}))
