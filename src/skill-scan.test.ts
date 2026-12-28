import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { frontmatter, isReviewSkill, scanSkills } from './agent-session'
import { driveRun, type DriverDeps, type Sent } from './skills'
import { cancelRun, finishSkill, mergeSkills, parseSkillRun, startRun, type SkillRun } from './skills'

const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})
const skill = async (dir: string, name: string, fm: string) => {
  await mkdir(join(dir, name), { recursive: true })
  await writeFile(join(dir, name, 'SKILL.md'), `---\n${fm}\n---\n\nbody\n`)
}

test('frontmatter: one-line, quoted and block values', () => {
  assert.deepEqual(frontmatter('---\nname: self-review\ndescription: "Review my own diff"\ndisable-model-invocation: true\n---\nx'), { name: 'self-review', description: 'Review my own diff', 'disable-model-invocation': 'true' })
  assert.deepEqual(frontmatter('---\ndescription: >\n  Audits the\n  change\nname: a\n---'), { description: 'Audits the change', name: 'a' })
  assert.deepEqual(frontmatter('no frontmatter'), {})
})

test('review-type filter: review/audit/lint/security/verify in the name, or a code-review phrase in the description; not other skills', () => {
  for (const [n, d] of [['self-review', ''], ['ponytail-audit', 'Quality audit'], ['x', '변경을 코드 리뷰해요'], ['security-scan', ''], ['pr', 'Reviews the diff of a pull request'], ['verify-pr', '']]) assert.ok(isReviewSkill(n, d), n)
  for (const [n, d] of [['grilling', 'Interview the user about a plan'], ['tdd', 'Test-driven development'], ['deploy', 'Ship it'], ['rex', 'inspect terminal output'], ['triage', 'categorise, verify, grill'], ['init-review-md', 'Draft REVIEW.md for code review']]) assert.ok(!isReviewSkill(n, d), n)
})

test('scan: project, user and installed plugin skills; user-only marked; project wins; codex reads .agents', async () => {
  const root = await mkdtemp(join(tmpdir(), 'skills-'))
  dirs.push(root)
  const ws = join(root, 'ws')
  const home = join(root, 'home')
  const config = join(root, 'profile')
  await skill(join(ws, '.claude', 'skills'), 'self-review', 'name: self-review\ndescription: Review the branch before a PR\ndisable-model-invocation: true')
  await skill(join(ws, '.claude', 'skills'), 'deploy', 'description: Ship it')
  await skill(join(config, 'skills'), 'two-words', 'name: review all\ndescription: review\ndisable-model-invocation: true') // Claude Code allows the space
  await skill(join(config, 'skills'), 'self-review', 'description: a user copy (the project one wins)')
  await skill(join(home, '.claude', 'skills'), 'code-audit', 'description: audit') // not read: CLAUDE_CONFIG_DIR names the profile
  await skill(join(root, 'cache', 'off', 'skills'), 'off-review', 'description: review')
  await mkdir(join(ws, '.claude'), { recursive: true })
  await writeFile(join(ws, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'off@m': true } }))
  await writeFile(join(ws, '.claude', 'settings.local.json'), JSON.stringify({ enabledPlugins: { 'off@m': false } }))
  const plugin = join(root, 'cache', 'ponytail')
  await skill(join(plugin, 'skills'), 'ponytail-review', 'description: Quality review of a change')
  await skill(join(root, 'cache', 'other', 'skills'), 'other-review', 'description: review')
  await skill(join(root, 'cache', 'here', 'skills'), 'here-review', 'description: review')
  await symlink(ws, join(root, 'link')) // the install names this workspace by another path
  await mkdir(join(config, 'plugins'), { recursive: true })
  await writeFile(join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'ponytail@market': [{ scope: 'user', installPath: plugin }], 'other@m': [{ scope: 'project', projectPath: '/elsewhere', installPath: join(root, 'cache', 'other') }], 'mine@m': [{ scope: 'local', projectPath: '/elsewhere', installPath: join(root, 'cache', 'other') }], 'here@m': [{ scope: 'local', projectPath: join(root, 'link'), installPath: join(root, 'cache', 'here') }], 'off@m': [{ scope: 'user', installPath: join(root, 'cache', 'off') }] } }))
  await skill(join(ws, '.agents', 'skills'), 'codex-review', 'description: review\ndisable-model-invocation: true')

  const got = await scanSkills(ws, 'claude', { CLAUDE_CONFIG_DIR: config }, home)
  assert.deepEqual(got, [
    { name: 'self-review', description: 'Review the branch before a PR', userOnly: true },
    { name: 'review all', description: 'review', userOnly: true },
    { name: 'ponytail:ponytail-review', description: 'Quality review of a change' },
    { name: 'here:here-review', description: 'review' }
  ])
  assert.deepEqual(await scanSkills(ws, 'codex', {}, home), [{ name: 'codex-review', description: 'review' }], 'codex: no typed skills')
})

test('merge: the agent report first (its description wins; user-only from SKILL.md), then the folders’ others', () => {
  const merged = mergeSkills([{ name: 'code-review', description: 'from the agent' }], [{ name: 'code-review', description: 'disk', userOnly: true }, { name: 'self-review', description: 'disk', userOnly: true }])
  assert.deepEqual(merged, [{ name: 'code-review', description: 'from the agent', userOnly: true }, { name: 'self-review', description: 'disk', userOnly: true }], 'the SKILL.md flag wins even when the agent names it')
  assert.deepEqual(mergeSkills(undefined, [{ name: 'a', description: '' }]), [{ name: 'a', description: '' }])
})

/** A fake session: the run on disk, the agent's states over time, and what the driver did. */
function fake(states: string[], onFollowUp: (run: { skillRun?: SkillRun }) => void) {
  let doc: { skillRun?: SkillRun } = {}
  let t = 0
  let i = 0
  const did: string[] = []
  let sent: Sent | undefined
  const d: DriverDeps = {
    run: async () => doc.skillRun,
    state: async () => states[Math.min(i++, states.length - 1)],
    focused: async () => true,
    hold: async (name, on) => void did.push(`${on ? 'hold' : 'go on'} ${name}`),
    type: async (_s, text) => void did.push(`type ${text}`),
    prompt: async (_s, name) => void did.push(`prompt ${name}`),
    owes: () => false,
    followUp: async (_s, name) => (did.push(`follow ${name}`), onFollowUp(doc)),
    fail: async (name, why) => {
      did.push(`fail ${name}`)
      const out = finishSkill(doc, name, 'failed', why, doc.skillRun?.id)
      if (typeof out !== 'string') doc = out.review
    },
    sent: () => sent,
    mark: async (x) => void (sent = x),
    stateAt: async () => undefined,
    sleep: async (ms) => void (t += ms),
    pause: async (ms) => void (t += ms),
    now: () => t
  }
  return { d, did, set: (r: { skillRun?: SkillRun }) => (doc = r), get: () => doc }
}

test('driver: waits for idle, types /name, waits for working then done, asks for the import; the agent’s done moves on', async () => {
  const f = fake(['working', 'done', 'working', 'working', 'done'], (doc) => {
    const out = finishSkill(doc, 'self-review', 'done', undefined, doc.skillRun?.id) // the agent imported and called review_skill_done
    if (typeof out !== 'string') f.set(out.review)
  })
  f.set(startRun({}, 't1', ['self-review'], ['self-review']) as { skillRun?: SkillRun })
  await driveRun(f.d, { pollMs: 1000, startMs: 10_000, maxMs: 60_000 })
  assert.deepEqual(f.did, ['type /self-review', 'follow self-review'])
  assert.equal(f.get().skillRun!.items[0].status, 'done')
})

test('driver: a run taken over from a worker that is gone goes on from the last text sent, never typing it twice', async () => {
  // The agent became idle at 50 ms: after the text sent at 10, before one "sent" at 90 (it never arrived).
  for (const [what, at, did] of [['name', 10, ['follow self-review']], ['import', 10, ['fail self-review']], ['name', 90, ['fail self-review']]] as const) {
    const f = fake(['done'], (doc) => {
      const out = finishSkill(doc, 'self-review', 'done', undefined, doc.skillRun?.id)
      if (typeof out !== 'string') f.set(out.review)
    })
    f.set(startRun({}, 't1', ['self-review'], ['self-review']) as { skillRun?: SkillRun })
    f.d.sent = () => ({ name: 'self-review', run: f.get().skillRun!.id, what, at })
    f.d.stateAt = async () => 50
    await driveRun(f.d, { pollMs: 1000, startMs: 3000, maxMs: 60_000 })
    assert.deepEqual(f.did, did)
  }
})

test('driver: a text waits for the person to open its workspace, says so once, and that wait is not the skill’s time', async () => {
  const f = fake(['done'], () => {})
  f.set(startRun({}, 't1', ['code-review']) as { skillRun?: SkillRun })
  let owed = true
  f.d.owes = () => owed
  f.d.focused = async () => f.d.now() >= 600_000 // far past maxMs
  f.d.prompt = async (_s, name) => {
    f.did.push(`prompt ${name}`)
    owed = false
    const out = finishSkill(f.get(), name, 'done', undefined, f.get().skillRun?.id)
    if (typeof out !== 'string') f.set(out.review)
  }
  await driveRun(f.d, { pollMs: 1000, startMs: 3000, maxMs: 60_000 })
  assert.deepEqual(f.did, ['hold code-review', 'go on code-review', 'prompt code-review'])
})

test('driver: a text refused because the person just left the workspace waits for them again', async () => {
  const f = fake(['done'], () => {})
  f.set(startRun({}, 't1', ['code-review']) as { skillRun?: SkillRun })
  let here = true
  f.d.focused = async () => here
  f.d.owes = () => true
  f.d.sleep = async () => void (here = true)
  f.d.prompt = async (_s, name) => {
    f.did.push(`prompt ${name}`)
    if (f.did.length === 1) throw ((here = false), Object.assign(new Error('not typed'), { untyped: true }))
    const out = finishSkill(f.get(), name, 'done', undefined, f.get().skillRun?.id)
    if (typeof out !== 'string') f.set(out.review)
  }
  await driveRun(f.d, { pollMs: 1000, startMs: 3000, maxMs: 60_000 })
  assert.deepEqual(f.did, ['prompt code-review', 'prompt code-review'])
})

test('driver: a text that was not typed leaves no mark behind; one nobody knows about keeps it and is not sent again', async () => {
  for (const [untyped, left] of [[true, undefined], [false, 'name']] as const) {
    const f = fake(['done'], () => {})
    f.set(startRun({}, 't1', ['self-review'], ['self-review']) as { skillRun?: SkillRun })
    let atFail: string | undefined
    const fail = f.d.fail
    f.d.fail = (...a) => ((atFail = f.d.sent()?.what), fail(...a))
    let here = true
    f.d.focused = async () => here
    f.d.sleep = async (ms) => ((here = true), f.d.pause(ms))
    f.d.type = async (_s, text) => {
      f.did.push(`type ${text}`)
      if (f.did.length > 1) return
      if (!untyped) here = false // the person left too: still no second try
      throw Object.assign(new Error('lost'), untyped ? { untyped: true } : {})
    }
    await driveRun(f.d, { pollMs: 1000, startMs: 3000, maxMs: 60_000 })
    assert.deepEqual([f.did, atFail], [['type /self-review', 'fail self-review'], left])
  }
})

test('driver: a typed skill that never starts fails, and the run goes on; untyped ones are left to the agent', async () => {
  const f = fake(['done'], () => {})
  const started = startRun({}, 't1', ['self-review', 'code-review'], ['self-review']) as { skillRun?: SkillRun }
  f.set(started)
  let polls = 0
  const run = f.d.run
  // code-review (the agent's) finishes on its own after a few polls.
  f.d.run = async () => {
    const r = await run()
    if (r?.items[1].status === 'running' && ++polls > 2) {
      const out = finishSkill(f.get(), 'code-review', 'done', undefined, f.get().skillRun?.id)
      if (typeof out !== 'string') f.set(out.review)
    }
    return run()
  }
  await driveRun(f.d, { pollMs: 1000, startMs: 3000, maxMs: 60_000 })
  assert.deepEqual(f.did, ['type /self-review', 'fail self-review'])
  assert.deepEqual(f.get().skillRun!.items.map((x) => x.status), ['failed', 'done'])
})

test('driver: a closed session fails the typed skill instead of waiting for hours; plain descriptions keep their continuation', async () => {
  const f = fake([undefined as unknown as string], () => {})
  f.set(startRun({}, 't1', ['self-review'], ['self-review']) as { skillRun?: SkillRun })
  await driveRun(f.d, { pollMs: 1000, startMs: 3000, maxMs: 60_000 })
  assert.deepEqual(f.did, ['fail self-review'])
  assert.equal(frontmatter('---\ndescription: Reviews\n  the branch diff\n---').description, 'Reviews the branch diff')
})

test('driver: the agent’s turn after the import ends without review_skill_done → failed with a hint, not hanging', async () => {
  const f = fake(['done', 'working', 'done', 'working', 'done'], () => {})
  f.set(startRun({}, 't1', ['self-review'], ['self-review']) as { skillRun?: SkillRun })
  await driveRun(f.d, { pollMs: 1000, startMs: 10_000, maxMs: 60_000 })
  assert.deepEqual(f.did, ['type /self-review', 'follow self-review', 'fail self-review'])
  const item = f.get().skillRun!.items[0]
  assert.equal(item.status, 'failed')
  assert.match(item.note ?? '', /skills\.fail\.noDone/)
})

test('driver: a permission prompt (waiting) during the import does not end its turn; the agent’s done after it counts', async () => {
  const f = fake(['done', 'working', 'done', 'working', 'waiting', 'waiting', 'waiting', 'working', 'done'], () => {})
  f.set(startRun({}, 't1', ['self-review'], ['self-review']) as { skillRun?: SkillRun })
  let polls = 0
  const state = f.d.state
  f.d.state = async (s) => {
    // Approved: the agent imports and calls review_skill_done while working again.
    if (++polls === 8) {
      const out = finishSkill(f.get(), 'self-review', 'done', undefined, f.get().skillRun?.id)
      if (typeof out !== 'string') f.set(out.review)
    }
    return state(s)
  }
  await driveRun(f.d, { pollMs: 1000, startMs: 10_000, maxMs: 60_000 })
  assert.deepEqual(f.did, ['type /self-review', 'follow self-review'])
  assert.equal(f.get().skillRun!.items[0].status, 'done')
})

test('a late review_skill_done from a cancelled run does not finish a new run of the same skill', () => {
  const first = startRun({}, 'term-1', ['code-review']) as { skillRun: SkillRun }
  const second = startRun(cancelRun(first), 'term-1', ['code-review']) as { skillRun: SkillRun }
  const onDisk = { skillRun: parseSkillRun(JSON.parse(JSON.stringify(second.skillRun))) as SkillRun }
  const out = finishSkill(onDisk, 'code-review', 'done', undefined, first.skillRun.id)
  assert.ok(typeof out !== 'string')
  assert.equal(out.review.skillRun!.items[0].status, 'running')
  const own = finishSkill(onDisk, 'code-review', 'done', undefined, second.skillRun.id)
  assert.ok(typeof own !== 'string')
  assert.equal(own.review.skillRun!.items[0].status, 'done')
})

test('driver: a run cancelled while the mark is saved sends nothing', async () => {
  const f = fake(['done'], () => {})
  f.set(startRun({}, 't1', ['code-review']) as { skillRun?: SkillRun })
  f.d.owes = () => true
  const mark = f.d.mark
  f.d.mark = async (x) => {
    if (x) f.set(cancelRun(f.get())) // the person presses Cancel meanwhile
    await mark(x)
  }
  await driveRun(f.d, { pollMs: 1000, startMs: 10_000, maxMs: 60_000 })
  assert.deepEqual([f.did, f.d.sent()], [[], undefined])
})
