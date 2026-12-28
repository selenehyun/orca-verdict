import { REVIEW_EXT } from './build.mjs'
import { type ChildProcess, fork } from 'node:child_process'
import { chmod, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, test } from 'orca/testing'
import { callTool, updateReview } from '../mcp/tools'
import { repliesDir } from './ask-reply'
import { reduce } from './decisions'
import { parseReview, serializeReview, type Review } from './format'
import { writeSubmitted } from './handoff'
import { ledgerPath, readLedger, recordDecisions } from './ledger-io'
import { makeRepo, strict } from './test-repo'

const dirs: string[] = []
const others: ChildProcess[] = []
afterEach(async () => {
  for (const c of others.splice(0)) c.kill('SIGKILL') // one still waiting for a word after a failed test would hold the run open
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})
const at = '2026-12-17T10:00:00Z'
const read = async (file: string): Promise<Review> => {
  const r = parseReview(await readFile(file, 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}
/** A repository with a review of two findings, `kb` larger than the small one. */
async function setUp(kb = 0) {
  const { root } = await makeRepo()
  dirs.push(root)
  const findings = [strict({ id: 'caps', file: 'src/a.ts', line: 2, severity: 'warning', title: 'Why caps?', message: 'TWO is shouting.' }, 'TWO'), strict({ id: 'four', file: 'src/a.ts', line: 4, severity: 'nit', title: 'New line', message: 'Needed?' }, 'four')]
  const create = async (id: string) => ((await callTool('review_create', { id, title: id, repo: { base: 'main', head: 'feature' }, findings }, { cwd: root })) as { path: string }).path
  const file = await create('r1')
  if (kb) await updateReview(file, (r) => ({ ...r, files: [...r.files, { path: 'big.txt', hunks: [{ header: '@@ -0,0 +1 @@', lines: Array.from({ length: kb * 10 }, (_, i) => ({ type: 'add' as const, newNo: i + 1, text: String(i).padEnd(98, 'x') })) }] }] }))
  return { root, file, create, dir: join(root, '.orca/reviews') }
}
const answer = (root: string, findingId: string) => ['review_answer', { id: 'r1', findingId, text: `about ${findingId}` }, { cwd: root }] as const
const answered = async (file: string) => (await read(file)).findings.map((f) => f.thread.map((e) => e.text).join())

/** The other process. `next`: where its next rename goes, or how it ended. It ends by itself, or after the test. */
function other(module: string, name: string, args: readonly unknown[]) {
  const child = fork(fileURLToPath(new URL('./fixtures/stepped.mjs', import.meta.url)), [JSON.stringify({ module, name, args })])
  others.push(child)
  const said: object[] = []
  let wake = () => {}
  child.on('message', (m: object) => (said.push(m), wake()))
  child.on('exit', (code) => (said.push({ exit: code }), wake()))
  return {
    say: (word: 'step' | 'run') => child.send!(word),
    async next(): Promise<object> {
      while (!said.length) await new Promise<void>((r) => (wake = r))
      return said.shift()!
    }
  }
}

for (const [size, kb] of [['small', 0], ['1.5 MB', 1200]] as const)
  test(`a save another process makes right before this one's rename is kept: a ${size} review`, async () => {
    const { root, file, dir } = await setUp(kb)
    const agent = other('../../mcp/tools', 'callTool', answer(root, 'caps'))
    assert.ok('to' in (await agent.next()))
    await callTool(...answer(root, 'four'))
    agent.say('run')
    assert.deepEqual(await agent.next(), { saved: true })
    assert.deepEqual(await answered(file), ['about caps', 'about four'])
    assert.deepEqual(await readdir(dir), [`r1${REVIEW_EXT}`], 'no lock and no temporary file stays')
  })

test('decisions two processes add to one ledger at the same moment are both in it', async () => {
  const { root, file, create } = await setUp()
  const [one, two] = await Promise.all([file, await create('r2')].map(async (f) => reduce(reduce(await read(f), { type: 'dismiss', ids: ['caps'], reason: 'intended', at }).review, { type: 'submit', at }).review))
  const worker = other('../ledger-io', 'recordDecisions', [root, one])
  assert.ok('to' in (await worker.next()))
  await recordDecisions(root, two!)
  worker.say('run')
  assert.deepEqual(await worker.next(), { saved: true })
  assert.deepEqual((await readLedger(root, 'feature')).entries.map((e) => e.id).sort(), ['r1/caps', 'r2/caps'])
})

test('a holder that slept while another took the lock over writes nothing old, and leaves the next lock alone', async () => {
  const { root, file, dir } = await setUp()
  const lock = join(dir, `.r1${REVIEW_EXT}.lock`)
  const slow = other('../../mcp/tools', 'callTool', answer(root, 'caps'))
  assert.deepEqual(await slow.next(), { to: lock })
  slow.say('step')
  assert.deepEqual(await slow.next(), { to: file }) // asleep with the lock, about to save
  await callTool(...answer(root, 'four'))
  await mkdir(lock)
  await writeFile(join(lock, 'next'), '')
  slow.say('step')
  assert.deepEqual(await slow.next(), { to: lock }, 'it tries again from the start')
  assert.deepEqual([await answered(file), await readdir(lock)], [['', 'about four'], ['next']])
  await rm(lock, { recursive: true })
  slow.say('run')
  assert.deepEqual(await slow.next(), { saved: true })
  assert.deepEqual(await answered(file), ['about caps', 'about four'])
})

test('a lock that stays taken, or a file that never holds still, ends the save with words and leaves the file as it is', async () => {
  const [agent, person, busy] = await Promise.all([setUp(), setUp(), setUp()])
  // A folder in the lock is what no waiter removes.
  for (const { dir } of [agent, person]) await mkdir(join(dir, `.r1${REVIEW_EXT}.lock`, 'stuck'), { recursive: true })
  const [before, base] = await Promise.all([readFile(agent.file, 'utf8'), readFile(person.file, 'utf8')])
  const mine = serializeReview(reduce(reduce(await read(person.file), { type: 'accept', ids: ['caps'], at }).review, { type: 'submit', at }).review)
  let n = 0
  await Promise.all([
    assert.rejects(callTool(...answer(agent.root, 'caps')), /nothing was saved.*review_get_decisions and send again/),
    // The code that puts the decisions back into the tab (editor/cards.ts handoffEnded), with why.
    assert.rejects(writeSubmitted(person.file, mine, base), /handoff\.notSubmitted.*save\.busy/),
    assert.rejects(updateReview(busy.file, async (r) => (await writeFile(busy.file, serializeReview({ ...r, summary: `other ${++n}` })), { ...r, summary: 'mine' })), /save\.busy/)
  ])
  assert.deepEqual([await readFile(agent.file, 'utf8'), await readFile(person.file, 'utf8')], [before, base])
  assert.equal((await read(busy.file)).summary, `other ${n}`)
})

test('files with review content are for their owner only, one from before at its next write', async () => {
  if (process.platform === 'win32') return
  const { root, file } = await setUp()
  const mode = async (path: string) => ((await stat(path)).mode & 0o777).toString(8)
  assert.equal(await mode(file), '600')
  await chmod(file, 0o644)
  await updateReview(file, (r) => reduce(reduce(r, { type: 'dismiss', ids: ['caps'], reason: 'intended', at }).review, { type: 'submit', at }).review)
  assert.equal(await mode(file), '600')
  await recordDecisions(root, await read(file))
  await callTool('review_reply', { id: 'q-mode', text: 'yes' }, { cwd: root })
  assert.deepEqual(await Promise.all([ledgerPath(root, 'feature'), join(repliesDir(homedir()), 'q-mode.json')].map(mode)), ['600', '600'])
})
