import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, realpath, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'
import { hostedTest, jailTest } from './test-jail'
import { fromCheckout, lacks, make, MakeError, tidy } from './screen-maker'

const folder = async () => realpath(await mkdtemp(join(tmpdir(), 'verdict-screens-')))
const run = async (file: string, ...args: string[]) => (await promisify(execFile)(file, args)).stdout as string

test('the folder of a run that a crash left is removed; that of one that goes on is not', async () => {
  const dir = await folder()
  const left = async (began: string) => {
    await mkdir(join(dir, 'run/work'), { recursive: true })
    await writeFile(join(dir, 'run/run.json'), JSON.stringify({ pid: process.pid, began }))
  }
  try {
    await left((await run('ps', '-o', 'lstart=', '-p', String(process.pid))).trim())
    await tidy(dir)
    assert.equal(existsSync(join(dir, 'run/work')), true)
    // The same number, begun at another time: not that process.
    await left('Thu Jan  1 00:00:00 1970')
    await mkdir(join(dir, 'run-old-1-1')) // one that could not be removed before
    await tidy(dir)
    assert.deepEqual(await readdir(dir), [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('pictures nobody looked at for two weeks go, and the oldest past 200 MB', async () => {
  const dir = await folder()
  const put = async (name: string, days: number, bytes = 1) => {
    await mkdir(join(dir, 'made', name), { recursive: true })
    await run('truncate', '-s', String(bytes), join(dir, 'made', name, '0.head.png'))
    await utimes(join(dir, 'made', name), new Date(), new Date(Date.now() - days * 24 * 3600 * 1000))
  }
  try {
    await Promise.all([put('today', 0, 150e6), put('yesterday', 1, 20e6), put('last-week', 7, 50e6), put('last-month', 30)])
    await tidy(dir)
    assert.deepEqual((await readdir(join(dir, 'made'))).sort(), ['today', 'yesterday'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

hostedTest('a commit is taken from a checkout without touching it, and a link in it leads nowhere', async () => {
  if (await lacks()) return // a run needs a browser and Node
  const dir = await folder()
  const top = join(dir, 'repo')
  const git = (...args: string[]) => run('git', '-C', top, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args)
  try {
    await mkdir(join(top, '.storybook'), { recursive: true })
    await writeFile(join(dir, 'outside.lock'), 'a lockfile that is not in the commit')
    await symlink(join(dir, 'outside.lock'), join(top, 'yarn.lock'))
    await writeFile(join(top, '.storybook/main.ts'), '')
    await writeFile(join(top, 'A.stories.tsx'), 'committed')
    for (const args of [['init', '-q'], ['add', '-A'], ['commit', '-qm', 'one']]) await git(...args)
    const sha = (await git('rev-parse', 'HEAD')).trim()
    await writeFile(join(top, 'A.stories.tsx'), 'being written')
    const before = await git('status', '--porcelain', '--branch')
    const side = { files: ['.storybook/main.ts', 'A.stories.tsx', 'yarn.lock'], write: fromCheckout(top, sha) }
    const steps: string[] = []
    await assert.rejects(make({ key: 'k', base: side, head: side, project: '', stories: ['A.stories.tsx'], scripts: true, checkouts: [], signal: new AbortController().signal, say: (s) => steps.push(s.step) }, join(dir, 'screens')), (e) => e instanceof MakeError && e.why === 'lock')
    assert.deepEqual(steps, ['files', 'install'])
    assert.equal(await git('status', '--porcelain', '--branch'), before)
    assert.deepEqual(await readdir(join(dir, 'screens')), ['made'], 'the work folders are gone')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const main = `export default { stories: ['../*.stories.js'], framework: '@storybook/html-vite' }`
const card = (text: string) => `export default { title: 'Card' }
export const Changed = () => '<b>${text}</b>'
export const Same = () => '<b>same</b>'
export const Restless = () => '<b>' + Math.random() + '</b>'`
/** A project with a Storybook, its lockfile made by its own package manager, and two commits. */
async function project(manager: string, lock: string[]) {
  const dir = await folder()
  const top = join(dir, 'repo')
  await mkdir(join(top, '.storybook'), { recursive: true })
  await writeFile(join(top, 'package.json'), JSON.stringify({ name: 'made-up', private: true, type: 'module', ...(manager.startsWith('npm') ? {} : { packageManager: manager }), devDependencies: { storybook: '^10.1.11', '@storybook/html-vite': '^10.1.11', vite: '^7.2.4' } }))
  await writeFile(join(top, '.storybook/main.js'), main)
  await writeFile(join(top, 'Card.stories.js'), card('before'))
  await promisify(execFile)(lock[0]!, lock.slice(1), { cwd: top, env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', CI: '' }, maxBuffer: 64 * 1024 * 1024 } as never)
  await rm(join(top, 'node_modules'), { recursive: true, force: true })
  const git = (...args: string[]) => run('git', '-C', top, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args)
  await writeFile(join(top, '.gitignore'), 'node_modules\n.yarn\n.pnp.*\n')
  const commit = async () => {
    await git('add', '-A')
    await git('commit', '-qm', 'one')
    const sha = (await git('rev-parse', 'HEAD')).trim()
    return { files: (await git('ls-tree', '-r', '--name-only', sha)).trim().split('\n'), write: fromCheckout(top, sha) }
  }
  await git('init', '-q')
  const base = await commit()
  await writeFile(join(top, 'Card.stories.js'), card('after'))
  const head = await commit()
  const at = join(dir, 'screens')
  return { dir, at, make: (signal: AbortSignal, say: (step: string) => void) => make({ key: 'k', base, head, project: '', stories: ['Card.stories.js'], scripts: true, checkouts: [], signal, say: (s) => say(s.step) }, at) }
}
for (const [manager, ...lock] of [
  ['npm', 'npm', 'install', '--package-lock-only', '--ignore-scripts'],
  ['pnpm@10.26.0', 'corepack', 'pnpm', 'install', '--lockfile-only', '--ignore-scripts'],
  ['yarn@4.12.0', 'corepack', 'yarn', 'install', '--mode=update-lockfile'],
  ['yarn@1.22.22', 'corepack', 'yarn', 'install', '--ignore-scripts']
] as [string, ...string[]][]) jailTest(`pictures of both commits, with ${manager}`, async () => {
  const p = await project(manager, lock)
  const t = Date.now()
  try {
    const steps: string[] = []
    const shots = await p.make(AbortSignal.timeout(120_000), (step) => (steps.at(-1) === step || (steps.push(step), console.log(manager, step, Date.now() - t)))).catch((e: MakeError) => { throw new Error(`${e.why ?? e.message}: ${e.out}`) })
    console.log(manager, 'done', Date.now() - t)
    assert.deepEqual(shots.map((s) => [s.name, !!s.base && !!s.head, !!s.same, !!s.unstable]), [['Changed', true, false, false], ['Restless', true, false, true], ['Same', true, true, false]])
    assert.deepEqual(await readdir(p.at), ['made'], 'the work folders are gone')
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('stopped in any step, it ends soon and leaves neither a process nor a folder', async () => {
  const p = await project('npm', ['npm', 'install', '--package-lock-only', '--ignore-scripts'])
  try {
    for (const at of ['install', 'build', 'pictures']) {
      const stop = new AbortController()
      let t = 0
      await assert.rejects(p.make(stop.signal, (step) => {
        if (step === at && !t) (t = 1), setTimeout(() => ((t = Date.now()), stop.abort(new Error('stopped'))), at === 'pictures' ? 300 : 2000)
      }), /stopped/)
      console.log('stopped in', at, Date.now() - t, 'ms')
      assert.ok(Date.now() - t < 10_000)
      assert.deepEqual(await readdir(p.at), ['made'])
      const left = (await run('/bin/ps', '-axo', 'command=')).split('\n').filter((l) => l.includes(p.at))
      assert.deepEqual(left, [])
    }
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
