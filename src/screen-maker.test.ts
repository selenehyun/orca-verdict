import { execFile } from 'node:child_process'
import { existsSync, realpathSync, renameSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'
import { pixels } from '../scripts/shots/compare.mjs'
import { hostedTest, jailTest, MAC, NODE } from './test-jail'
import { fromCheckout, lacks, make, MakeError, managerOf, tidy } from './screen-maker'

const folder = async () => realpath(await mkdtemp(join(tmpdir(), 'verdict-screens-')))
const run = async (file: string, ...args: string[]) => (await promisify(execFile)(file, args)).stdout as string

/** What is in `at`, and what a run left in the temporary folder, where the tools work on macOS. */
const kept = async (at: string) => [...await readdir(at), ...(await readdir(tmpdir())).filter((n) => n.startsWith('vd-'))]
/** The programs of the runs of `at`, by their command lines, which hold real paths. */
const programs = async (at: string) => {
  const places = [`${await realpath(at)}/`, `${await realpath(tmpdir())}/vd-`]
  return (await run('/bin/ps', '-axo', 'command=')).split('\n').filter((l) => places.some((p) => l.includes(p)))
}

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
    await assert.rejects(make({ key: 'k', base: side, head: side, project: '', stories: ['A.stories.tsx'], build: { command: 'false', output: 'out' }, scripts: true, checkouts: [], signal: new AbortController().signal, say: (s) => steps.push(s.step) }, join(dir, 'screens')), (e) => e instanceof MakeError && e.why === 'lock' && e.side === 'after')
    assert.deepEqual(steps, ['files'])
    assert.equal(await git('status', '--porcelain', '--branch'), before)
    assert.deepEqual(await kept(join(dir, 'screens')), ['made'], 'the work folders are gone')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('filters and hooks of the checkout do not run', async () => {
  const dir = await folder()
  const top = join(dir, 'repo')
  const git = (...args: string[]) => run('git', '-C', top, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args)
  try {
    await mkdir(join(top, 'hooks'), { recursive: true })
    await writeFile(join(top, '.gitattributes'), 'secret filter=crypt')
    await writeFile(join(top, 'secret'), 'as committed')
    await writeFile(join(top, 'hooks/post-index-change'), `#!/bin/sh\ntouch '${dir}/hook-ran'\n`)
    await chmod(join(top, 'hooks/post-index-change'), 0o755)
    for (const args of [['init', '-q'], ['add', '-A'], ['commit', '-qm', 'one'], ['config', 'filter.crypt.smudge', 'echo decrypted'], ['config', 'filter.crypt.required', 'true'], ['config', 'core.hooksPath', 'hooks']]) await git(...args)
    await mkdir(join(dir, 'out'))
    await fromCheckout(top, (await git('rev-parse', 'HEAD')).trim())(join(dir, 'out'), new AbortController().signal)
    assert.deepEqual([await readFile(join(dir, 'out/secret'), 'utf8'), existsSync(join(dir, 'hook-ran'))], ['as committed', false])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

hostedTest('a folder that cannot be written to is not called another run, and a temporary folder in the home folder is named', async () => {
  const dir = await folder()
  const none = { files: [], write: async () => {} }
  const start = () => make({ key: 'k', base: none, head: none, project: '', stories: [], build: { command: 'false', output: 'out' }, scripts: true, checkouts: [], signal: new AbortController().signal, say() {} }, dir)
  const was = process.env.TMPDIR
  try {
    await mkdir(join(dir, 'made'))
    if (MAC) {
      process.env.TMPDIR = homedir()
      await assert.rejects(start(), (e) => e instanceof MakeError && e.why === 'files' && e.out.includes('inside the home folder'))
      process.env.TMPDIR = was
      assert.deepEqual(await kept(dir), ['made'])
    }
    await chmod(dir, 0o555)
    await assert.rejects(start(), (e) => (e as { code?: string }).code === 'EACCES')
  } finally {
    if (MAC) process.env.TMPDIR = was
    await chmod(dir, 0o755)
    await rm(dir, { recursive: true, force: true })
  }
})

const main = `export default { stories: ['../*.stories.js'], framework: '@storybook/html-vite' }`
const card = (text: string) => `export default { title: 'Card' }
export const Changed = () => '<b>${text}</b>'
export const Same = () => '<b>same</b>'
export const Restless = () => '<b>' + Math.random() + '</b>'`
/** A project with a Storybook, its lockfile made by its own package manager, and two commits. */
async function project(manager: string, lock: string[], command: string) {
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
  return { dir, at, make: (signal: AbortSignal, say: (step: string) => void) => make({ key: 'k', base, head, project: '', stories: ['Card.stories.js'], build: { command, output: 'storybook-static' }, scripts: true, checkouts: [], signal, say: (s) => say(s.step) }, at) }
}
for (const [manager, command, ...lock] of [
  ['npm', 'npx storybook build', 'npm', 'install', '--package-lock-only', '--ignore-scripts'],
  ['pnpm@10.26.0', 'pnpm storybook build', 'corepack', 'pnpm', 'install', '--lockfile-only', '--ignore-scripts'],
  ['yarn@4.12.0', 'yarn storybook build', 'corepack', 'yarn', 'install', '--mode=update-lockfile'],
  ['yarn@1.22.22', 'yarn storybook build', 'corepack', 'yarn', 'install', '--ignore-scripts']
] as [string, string, ...string[]][]) jailTest(`pictures of both commits, with ${manager}`, async () => {
  const p = await project(manager, lock, command)
  const t = Date.now()
  try {
    const steps: string[] = []
    const shots = await p.make(AbortSignal.timeout(120_000), (step) => (steps.at(-1) === step || (steps.push(step), console.log(manager, step, Date.now() - t)))).catch((e: MakeError) => { throw new Error(`${e.why ?? e.message}: ${e.out}`) })
    console.log(manager, 'done', Date.now() - t)
    assert.deepEqual(shots.map((s) => [s.name, !!s.base && !!s.head, !!s.same, !!s.unstable]), [['Changed', true, false, false], ['Restless', true, false, true], ['Same', true, true, false]])
    assert.deepEqual(await kept(p.at), ['made'], 'the work folders are gone')
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('stopped in any step, it ends soon and leaves neither a process nor a folder', async () => {
  const p = await project('npm', ['npm', 'install', '--package-lock-only', '--ignore-scripts'], 'npx storybook build')
  try {
    for (const at of ['install', 'build', 'pictures', 'writing']) {
      const stop = new AbortController()
      let t = 0
      await assert.rejects(p.make(stop.signal, (step) => {
        if (t || step !== (at === 'writing' ? 'pictures' : at)) return
        t = 1
        const now = () => ((t = Date.now()), stop.abort(new Error('stopped')))
        // The pictures are being written: no wait for a file can end without this being asked in between.
        const look = (): unknown => stop.signal.aborted || (existsSync(join(p.at, 'run/made')) ? now() : setImmediate(look))
        if (at === 'writing') look()
        else setTimeout(now, at === 'pictures' ? 300 : 2000)
      }).finally(() => stop.abort()), /stopped/)
      console.log('stopped in', at, Date.now() - t, 'ms')
      assert.ok(Date.now() - t < 10_000)
      assert.deepEqual([await kept(p.at), await readdir(join(p.at, 'made'))], [['made'], []])
      assert.deepEqual(await programs(p.at), [])
    }
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})

/** A project whose `storybook` is a program of its own (.storybook/main.mjs), so it needs no network and does what a hostile one could.
 *  `story`: what each story's page does. `also`: what the build does first, with `out`, its folder. */
async function madeUp(o: { links?: Record<string, string>; output?: string; story: (side: 'before' | 'after') => Record<string, string>; also?: string; files?: Record<string, string>; lock?: string[] }) {
  const dir = await folder()
  const top = join(dir, 'repo')
  await mkdir(top)
  const git = (...args: string[]) => run('git', '-C', top, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args)
  const put = async (files: Record<string, string>) => {
    for (const [path, text] of Object.entries(files)) (await mkdir(dirname(join(top, path)), { recursive: true }), await writeFile(join(top, path), text))
  }
  const page = (side: 'before' | 'after') => `<!doctype html><body class="sb-show-main"><script>const all = ${JSON.stringify(o.story(side))}; new Function(all[new URLSearchParams(location.search).get('id')])()</script>`
  const main = (side: 'before' | 'after') => `// ${side}
import fs from 'node:fs'
import { dirname, join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
export default async (out) => {
  fs.mkdirSync(out, { recursive: true })
  ${o.also ?? ''}
  fs.writeFileSync(join(out, 'index.json'), ${JSON.stringify(JSON.stringify({ v: 5, entries: Object.fromEntries(Object.keys(o.story(side)).map((id) => [id, { type: 'story', id, title: 'Card', name: id, importPath: './Card.stories.js' }])) }))})
  fs.writeFileSync(join(out, 'iframe.html'), ${JSON.stringify(page(side))})
}`
  await git('init', '-q')
  await put({
    'package.json': JSON.stringify({ name: 'made-up', private: true, dependencies: { storybook: 'file:./sb' } }),
    'sb/package.json': JSON.stringify({ name: 'storybook', version: '10.0.0', bin: './bin.mjs' }),
    'sb/bin.mjs': `import { pathToFileURL } from 'node:url'\nawait (await import(pathToFileURL(process.cwd() + '/.storybook/main.mjs'))).default(process.cwd() + '/out')`,
    'Card.stories.js': '', '.gitignore': 'node_modules\n', ...o.files
  })
  for (const [path, target] of Object.entries(o.links ?? {})) await symlink(target, join(top, path))
  if (!Object.keys(o.files ?? {}).some((f) => f.includes('lock'))) await promisify(execFile)('npm', ['install', '--package-lock-only', '--ignore-scripts'], { cwd: top } as never)
  const commit = async (side: 'before' | 'after') => {
    await put({ '.storybook/main.mjs': main(side) })
    await git('add', '-A')
    await git('commit', '-qm', side)
    const sha = (await git('rev-parse', 'HEAD')).trim()
    return { files: (await git('ls-tree', '-r', '--name-only', sha)).trim().split('\n'), write: fromCheckout(top, sha) }
  }
  const [base, head] = [await commit('before'), await commit('after')]
  const at = join(dir, 'screens')
  const steps: string[] = []
  return { dir, top, at, steps, make: (checkouts: string[] = [], signal = AbortSignal.timeout(150_000)) => make({ key: 'k', base, head, project: '', stories: ['Card.stories.js'], build: { command: 'node node_modules/storybook/bin.mjs', output: o.output ?? 'out' }, scripts: false, checkouts, signal, say: (s) => { steps.push(s.step); console.log(s.step, s.side ?? '') } }, at) }
}
const plain = () => ({ plain: `document.body.textContent = 'card'` })
const failure = (e: unknown) => (e instanceof MakeError ? { why: e.why, side: e.side, out: e.out } : Promise.reject(e))

/** What tools look for in every folder up, as a person may have it in the home folder. */
const HOME_FILES = {
  '.yarnrc.yml': 'npmRegistries:\n  "//registry.example":\n    npmAuthToken: the-secret\n', '.npmrc': '//registry.example/:_authToken=the-secret\n', 'package.json': '{ "name": "the-secret" }',
  'tsconfig.json': '{}', 'babel.config.json': '{}', 'postcss.config.cjs': 'module.exports = {}', '.git': 'gitdir: /nowhere'
}
/** A monorepo as many are: Yarn by `yarnPath`, turbo, and a package whose built files are in no commit. Its pictures go below the home folder, as a person's do. */
async function monorepo(turbo: string) {
  const dir = await folder()
  const top = join(dir, 'repo')
  const put = async (files: Record<string, string>) => { for (const [path, text] of Object.entries(files)) (await mkdir(dirname(join(top, path)), { recursive: true }), await writeFile(join(top, path), text)) }
  const card = (text: string) => `import { label } from '@example/ui'\nexport default { title: 'Card' }\nexport const One = () => '<b>' + label + ' ${text}</b>'`
  await put({
    'package.json': JSON.stringify({ name: 'example', private: true, packageManager: 'yarn@4.12.0', workspaces: ['apps/*', 'packages/*'], devDependencies: { turbo } }),
    '.yarnrc.yml': 'nodeLinker: node-modules\n', '.gitignore': 'node_modules\ndist\nstorybook-static\n.turbo\n',
    'turbo.json': JSON.stringify({ tasks: { build: { dependsOn: ['^build'], outputs: ['dist/**'] }, 'build-storybook': { dependsOn: ['^build'], outputs: ['storybook-static/**'] } } }),
    'packages/ui/package.json': JSON.stringify({ name: '@example/ui', version: '1.0.0', type: 'module', main: 'dist/index.js', scripts: { build: 'node build.mjs' } }),
    // With a socket where tsx makes its own: its path must not be too long.
    'packages/ui/build.mjs': `import fs from 'node:fs'\nimport { createServer } from 'node:net'\nimport { tmpdir } from 'node:os'\nconst at = tmpdir() + '/tsx-' + process.getuid()\nfs.mkdirSync(at, { recursive: true })\nconst socket = at + '/' + String(process.pid).padStart(5, '0') + '.pipe'\nawait new Promise((done, fail) => { const s = createServer().on('error', fail).listen(socket, () => { if (!fs.existsSync(socket) || !fs.lstatSync(socket).isSocket()) fail(new Error('no socket at ' + socket)); s.close(done) }) })\nfs.mkdirSync('dist', { recursive: true })\nfs.writeFileSync('dist/index.js', 'export const label = "from the package"')`,
    'apps/web/package.json': JSON.stringify({ name: 'web', private: true, type: 'module', scripts: { 'build-storybook': 'storybook build' }, dependencies: { '@example/ui': 'workspace:*' }, devDependencies: { storybook: '^10.1.11', '@storybook/html-vite': '^10.1.11', vite: '^7.0.0' } }),
    'apps/web/.storybook/main.js': main, 'apps/web/Card.stories.js': card('before')
  })
  const env = { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', CI: '', YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' }
  const yarn = (...args: string[]) => promisify(execFile)('corepack', ['yarn', ...args], { cwd: top, env, maxBuffer: 64 * 1024 * 1024 } as never)
  await yarn('set', 'version', '4.12.0', '--yarn-path')
  await yarn('install', '--mode=update-lockfile')
  const git = (...args: string[]) => run('git', '-C', top, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args)
  const commit = async () => {
    await git('add', '-A')
    await git('commit', '-qm', 'one')
    const sha = (await git('rev-parse', 'HEAD')).trim()
    return { files: (await git('ls-tree', '-r', '--name-only', sha)).trim().split('\n'), write: fromCheckout(top, sha) }
  }
  await git('init', '-q')
  const base = await commit()
  await put({ 'apps/web/Card.stories.js': card('after') })
  const head = await commit()
  const steps: string[] = []
  const at = await mkdtemp(join(homedir(), '.verdict-test-'))
  return {
    dir, at, top, yarn, steps,
    make: (checkouts: string[], output = 'apps/web/storybook-static') => make({
      key: 'k', base, head, project: 'apps/web', stories: ['apps/web/Card.stories.js'], build: { command: 'yarn turbo run build-storybook --filter=web', output }, scripts: false, checkouts, signal: AbortSignal.timeout(200_000), say: (s) => steps.push(`${s.step} ${s.side ?? ''}`)
    }, at)
  }
}
for (const turbo of ['2.11.17', '2.5.8']) jailTest(`a Storybook that needs a package of its monorepo built first, with turbo ${turbo}: installed here, and copied from a checkout, whatever the home folder holds`, async () => {
  const p = await monorepo(turbo)
  const put: string[] = []
  const said = (e: MakeError) => { throw new Error(`${e.why ?? e.message}: ${e.out}`) }
  try {
    // Never over a file that is there.
    for (const [name, text] of Object.entries(HOME_FILES)) (await writeFile(join(homedir(), name), text, { flag: 'wx' }), put.push(name))
    const seen = (shots: Awaited<ReturnType<typeof p.make>>) => shots.map((s) => [s.path, s.name, !!s.base && !!s.head, !!s.same])
    const one = [['apps/web/Card.stories.js', 'One', true, false]]
    assert.deepEqual(seen(await p.make([]).catch(said)), one)
    // Nothing is installed then, so nothing brings Yarn but the step for it alone.
    await p.yarn('install')
    assert.deepEqual(seen(await p.make([p.top]).catch(said)), one)
    // The command goes well, and writes to another folder than the one that was given.
    const { why, side, out } = await p.make([p.top], 'apps/web/dist').catch(failure) as { why: string; side: string; out: string }
    assert.deepEqual([why, side], ['output', 'after'])
    assert.match(out, /1 successful|2 successful|cached/)
    assert.deepEqual(await kept(p.at), ['made'], 'the work folders are gone')
  } finally {
    for (const name of put) await rm(join(homedir(), name))
    await rm(p.at, { recursive: true, force: true })
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('the folder of the build is not a link to another one, and an index.json of an earlier build does not count', async () => {
  const place = await folder()
  await writeFile(join(place, 'index.json'), '{"entries":{}}')
  for (const o of [
    { output: 'linked', also: `fs.symlinkSync(${JSON.stringify(place)}, 'linked')` },
    { output: 'old', files: { 'old/index.json': '{"entries":{}}' } }
  ]) {
    const p = await madeUp({ story: plain, ...o })
    try {
      const { why, side } = await p.make().catch(failure) as { why: string; side: string }
      assert.deepEqual([why, side], ['output', 'after'], o.output)
    } finally {
      await rm(p.dir, { recursive: true, force: true })
    }
  }
  await rm(place, { recursive: true, force: true })
})
test('of the package manager a commit names only a name and a version are taken, never an address', () => {
  const of = (packageManager: unknown) => managerOf(JSON.stringify({ packageManager }))
  assert.equal(of('yarn@4.12.0'), 'yarn@4.12.0')
  assert.equal(of('pnpm@10.26.0+sha512.aB3_-9'), 'pnpm@10.26.0+sha512.aB3_-9')
  for (const bad of ['yarn@https://example.com/yarn.js', 'yarn@file:./own.cjs', 'npm@11.0.0', 'yarn@4', 'yarn@4.12.0 https://example.com', 'yarn@4.12.0\nx', 7, undefined]) assert.equal(of(bad), undefined, String(bad))
  assert.equal(managerOf('{'), undefined)
})

jailTest('a long story is photographed whole', async () => {
  const p = await madeUp({ story: (side) => ({ long: `document.body.innerHTML = '<div style="height: 2500px">long</div>${side}'` }) })
  try {
    const [shot] = await p.make()
    const png = await readFile(join(p.at, 'made/k', shot!.head!)) as Uint8Array<ArrayBuffer>
    assert.ok(new DataView(png.buffer, png.byteOffset).getUint32(20) > 2500)
    assert.equal(!!shot!.same, false)
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('pictures hold animations still while canvas drawing goes on', async () => {
  const record = `
    const strip = document.createElement('canvas')
    strip.width = 512
    strip.height = 1
    strip.style.cssText = 'position:fixed;top:0;left:0'
    document.body.append(strip)
    const ctx = strip.getContext('2d')
    // Carry the state in the first PNG row so it belongs to the captured frame.
    let previous
    const record = () => {
      const style = getComputedStyle(card)
      const json = JSON.stringify({ opacity: style.opacity, transform: style.transform,
        animations: document.getAnimations().map((a) => ({ state: a.playState, currentTime: a.currentTime, pending: a.pending })) })
      if (window.spinnerFrames) {
        window.spinnerFrames.push([performance.timeOrigin + performance.now(), JSON.parse(json), style.backgroundColor])
        if (window.spinnerFrames.length > 40) window.spinnerFrames.shift()
      }
      if (json !== previous) {
        const row = ctx.createImageData(512, 1)
        for (let i = 0; i < 512; i++) {
          row.data[i * 4] = json.charCodeAt(i) || 0
          row.data[i * 4 + 3] = 255
        }
        ctx.putImageData(row, 0, 0)
        previous = json
      }
      requestAnimationFrame(record)
    }
    record()`
  const fade = (side: 'before' | 'after', slow = false, end = 1) => `
    document.body.innerHTML = '<style>@keyframes fade { from { opacity: 0 } to { opacity: ${end} } }</style>' +
      '<b style="animation:fade 10s both">card</b>'
    const card = document.querySelector('b')
    if (${side === 'before'}) card.getAnimations().forEach((a) => a.finish())
    if (${side === 'after' && slow}) requestAnimationFrame(() => {
      const until = performance.now() + 250
      while (performance.now() < until) {}
    })
    ${record}`
  const spinner = (side: 'before' | 'after') => `
      document.body.innerHTML = '<style>@keyframes spin { to { transform: rotate(360deg) } }</style>' +
        '<div style="width:80px;height:20px;background:blue;animation:spin 700ms linear infinite"></div>'
      const card = document.querySelector('div')
      const fade = document.body.animate({ opacity: [0, 1] }, { duration: 10000, fill: 'both' })
      const [spin] = card.getAnimations()
      if (${!!process.env.SPINNER_PROOF}) window.spinnerFrames = []
      if (${side === 'after'}) {
        fade.finish = () => { throw new DOMException('Playback rate changed', 'InvalidStateError') }
        card.style.background = 'red'
        const ready = Object.getOwnPropertyDescriptor(Animation.prototype, 'ready').get
        const time = Object.getOwnPropertyDescriptor(Animation.prototype, 'currentTime')
        let resolved = false
        Object.defineProperties(spin, {
          ready: { get: () => ready.call(spin).then(() => new Promise((resolve) => requestAnimationFrame(() => {
            resolved = true
            resolve(spin)
          }))) },
          currentTime: { get: () => time.get.call(spin), set: (value) => {
            time.set.call(spin, value)
            if (resolved) card.style.background = 'blue'
            window.spinnerFrames?.push([performance.timeOrigin + performance.now(), 'hold', value])
          } }
        })
      } else {
        fade.pause()
        fade.currentTime = 10000
        spin.pause()
        spin.currentTime = 0
      }
      ${record}`
  if (process.env.SPINNER_PROOF) {
    const samples = Number(process.env.SPINNER_SAMPLES) || 40
    for (let offset = 0; offset < samples; offset += 45) {
      const p = await madeUp({ story: (side) => Object.fromEntries(Array.from({ length: Math.min(45, samples - offset) }, (_, i) => [`spinner${offset + i + 1}`, spinner(side)])) })
      try {
        const shots = await p.make()
        const failed = shots.filter((s) => !s.base || !s.head || !s.same || s.unstable)
        console.log('Spinner proof', JSON.stringify({ offset, samples: shots.length, failed }))
        assert.deepEqual(failed, [])
      } finally {
        await rm(p.dir, { recursive: true, force: true })
      }
    }
    return
  }
  const p = await madeUp({ story: (side) => ({
    spinner: spinner(side),
    fade: fade(side),
    slowFade: fade(side, true),
    changedFade: fade(side, true, side === 'after' ? 0.4 : 1),
    svg: `
      document.body.innerHTML = '<svg width="120" height="40"><circle cx="10" cy="20" r="8">' +
        (${side === 'after'} ? '<animate attributeName="cx" from="10" to="110" dur="1s" repeatCount="indefinite"/>' : '') +
        '</circle></svg>'`,
    expands: `
      document.body.style.margin = '0'
      document.body.innerHTML = '<style>@keyframes dim { from { opacity: 0 } to { opacity: .25 } }</style><div>card</div>'
      const card = document.querySelector('div')
      const expand = () => { card.style.height = '1400px'; card.style.borderBottom = '4px solid blue' }
      if (${side === 'after'}) {
        card.addEventListener('animationend', expand, { once: true })
        card.style.animation = 'dim 1s 2s none'
      } else expand()`,
    lateHeight: `
      document.body.style.margin = '0'
      document.body.innerHTML = '<style>@media (min-height: 1400px) { footer { height: 40px } }</style>' +
        '<div>card</div><footer></footer>'
      const card = document.querySelector('div')
      const height = card.animate({ height: ['20px', '1400px'] }, { duration: 10000, fill: 'both' })
      if (${side === 'before'}) {
        height.pause()
        height.currentTime = 10000
      } else {
        height.finish = () => { throw new DOMException('Playback rate changed', 'InvalidStateError') }
        const ready = Object.getOwnPropertyDescriptor(Animation.prototype, 'ready').get
        Object.defineProperty(height, 'ready', { get: () => ready.call(height).then(() =>
          new Promise((resolve) => setTimeout(() => resolve(height), 350))) })
      }`,
    canvas: `
      document.body.innerHTML = '<canvas width="80" height="30"></canvas>'
      const ctx = document.querySelector('canvas').getContext('2d')
      setInterval(() => {
        ctx.fillStyle = '#' + Math.floor(Math.random() * 2 ** 24).toString(16).padStart(6, '0')
        ctx.fillRect(0, 0, 80, 30)
      }, 16)`
  }) })
  try {
    const shots = await p.make()
    const diagnose = async (shot: (typeof shots)[number]) => {
      assert.ok(shot.base && shot.head, `${shot.name}: missing PNG`)
      const [base, head] = await Promise.all([shot.base, shot.head].map(async (name) => pixels(await readFile(join(p.at, 'made/k', name)))))
      const state = ({ data, size }: typeof base) => {
        let json = ''
        for (let x = 0; x < 512 && data[x * size]; x++) json += String.fromCharCode(data[x * size])
        return json
      }
      let count = 0, max = 0
      assert.deepEqual([head.width, head.height], [base.width, base.height], `${shot.name}: before ${state(base)}, after ${state(head)}`)
      for (let i = base.width; i < base.width * base.height; i++) {
        const delta = Math.max(...[0, 1, 2].map((c) => Math.abs(base.data[i * base.size + c] - head.data[i * head.size + c])))
        if (delta) count++
        max = Math.max(max, delta)
      }
      return { count, message: `${shot.name}: before ${state(base)}, after ${state(head)}, ${count} different pixels, max RGB delta ${max}/255` }
    }
    const different = shots.filter((s) => ['spinner', 'fade', 'slowFade'].includes(s.name) && (!s.same || s.unstable))
    if (different.length) assert.fail((await Promise.all(different.map(diagnose))).map((d) => d.message).join('\n'))
    const changed = await diagnose(shots.find((s) => s.name === 'changedFade')!)
    assert.ok(changed.count > 0, changed.message)
    assert.deepEqual(Object.fromEntries(shots.map((s) => [s.name, [!!s.base && !!s.head, !!s.same, !!s.unstable]])), {
      spinner: [true, true, false], fade: [true, true, false], slowFade: [true, true, false], changedFade: [true, false, false], svg: [true, true, false], expands: [true, true, false], lateHeight: [true, true, false], canvas: [true, false, true]
    })
    for (const [name, height] of [['expands', 1404], ['lateHeight', 1440]] as const) {
      const png = await readFile(join(p.at, 'made/k', shots.find((s) => s.name === name)!.head!)) as Uint8Array<ArrayBuffer>
      assert.equal(new DataView(png.buffer, png.byteOffset).getUint32(20), height, name)
    }
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('a story side needs two successful pictures in three tries', async () => {
  const p = await madeUp({ story: (side) => {
    const retry = (name: string, failures: number) => `
      document.body.textContent = 'card'
      if (${side === 'after'}) {
        const taken = Number(localStorage.getItem('${name}'))
        localStorage.setItem('${name}', taken + 1)
        if (taken < ${failures}) CSSStyleSheet.prototype.replaceSync = () => { throw Error('Cannot hide the caret') }
      }`
    return { recovers: retry('recovers', 1), broken: retry('broken', 2), ...plain() }
  } })
  try {
    const shots = await p.make()
    assert.deepEqual(shots.map((s) => [s.name, s.errors, s.same, s.unstable]), [
      ['broken', { head: 'freeze' }, undefined, undefined],
      ['recovers', undefined, true, undefined], ['plain', undefined, true, undefined]
    ])
    for (const shot of shots) {
      assert.ok(shot.base && (await readFile(join(p.at, 'made/k', shot.base))).length > 0)
      if (shot.name === 'broken') assert.equal(shot.head, undefined)
      else assert.ok(shot.head && (await readFile(join(p.at, 'made/k', shot.head))).length > 0)
    }
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('a run without a picture keeps the earlier result', async () => {
  const p = await madeUp({ story: () => ({ plain: `CSSStyleSheet.prototype.replaceSync = () => { throw Error('Cannot hide the caret') }` }) })
  const at = join(p.at, 'made/k')
  const saved = { 'made.json': JSON.stringify([{ path: 'Card.stories.js', name: 'plain', base: '0.base.png', head: '0.head.png', same: true }]), '0.base.png': 'earlier picture', '0.head.png': 'earlier picture' }
  try {
    await mkdir(at, { recursive: true })
    for (const [name, data] of Object.entries(saved)) await writeFile(join(at, name), data)
    await assert.rejects(p.make(), (e) => e instanceof MakeError && e.why === 'other')
    assert.deepEqual((await readdir(at)).sort(), Object.keys(saved).sort())
    for (const [name, data] of Object.entries(saved)) assert.equal(await readFile(join(at, name), 'utf8'), data)
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('a huge file in the build is not read', async () => {
  const p = await madeUp({
    also: `fs.closeSync(fs.openSync(join(out, 'huge'), 'w')); fs.truncateSync(join(out, 'huge'), 2 ** 30)`,
    story: () => ({ huge: `document.body.className = ''; fetch('/huge').then((r) => { document.body.textContent = r.ok ? String(Math.random()) : 'refused'; document.body.className = 'sb-show-main' })` })
  })
  try {
    assert.deepEqual((await p.make()).map((s) => [!!s.same, !!s.unstable]), [[true, false]])
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('pipes in the build hold nothing up', async () => {
  const p = await madeUp({
    also: `for (const n of [1, 2, 3, 4]) execFileSync('mkfifo', [join(out, 'pipe' + n)])`,
    story: () => ({ pipes: `document.body.innerHTML = [1, 2, 3, 4].map((n) => '<img src="/pipe' + n + '">').join('')` })
  })
  try {
    assert.equal((await p.make()).length, 1)
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('a story that never ends is named, with its side', async () => {
  const p = await madeUp({ story: () => ({ endless: 'for (;;);' }) })
  try {
    assert.deepEqual(await p.make().catch(failure), { why: 'browser', side: 'after', out: 'Card / endless' })
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('packages of a checkout are used only when they are not older than its lockfile', async () => {
  const p = await madeUp({ story: plain })
  const mark = join(p.top, 'node_modules/.package-lock.json')
  try {
    // Nothing is installed in it: were it copied, there would be no Storybook.
    await mkdir(join(p.top, 'node_modules'))
    await writeFile(mark, '')
    await utimes(mark, new Date(0), new Date(0))
    assert.equal((await p.make([p.top])).length, 1)
    // Now a Storybook of its own: used, its build says so.
    await mkdir(join(p.top, 'node_modules/storybook'))
    await writeFile(join(p.top, 'node_modules/storybook/package.json'), JSON.stringify({ name: 'storybook', bin: './bin.mjs' }))
    await writeFile(join(p.top, 'node_modules/storybook/bin.mjs'), `console.log('the copied one'); process.exit(1)`)
    await writeFile(mark, '')
    const got = await p.make([p.top]).catch(failure) as { why: string; side: string; out: string }
    assert.deepEqual([got.why, got.side], ['build', 'after'])
    assert.match(got.out, /the copied one/)
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})

for (const outcome of ['retry', 'install', 'partial', 'readonly', 'linked'] as const) jailTest(`a checkout removed while its packages are copied: ${outcome}`, async () => {
  const p = await madeUp({ story: plain, links: outcome === 'linked' ? { '.yarn': 'cache-target' } : {}, files: { 'packages/a/package.json': '{}', 'cache-target/keep': '' }, also: `console.log(fs.existsSync('node_modules/partial') || fs.existsSync('cache-target/cache') ? 'leftover' : 'clean'); process.exit(1)` })
  const other = join(p.dir, 'other')
  const shared = 'packages/a/node_modules'
  const native = realpathSync.native
  let sawRoot = false
  let interrupted = false
  try {
    await mkdir(join(p.top, 'node_modules'))
    await writeFile(join(p.top, 'node_modules/.package-lock.json'), '')
    if (outcome === 'readonly') {
      await mkdir(join(p.top, 'node_modules/partial'))
      await writeFile(join(p.top, 'node_modules/partial/file'), '')
      await chmod(join(p.top, 'node_modules/partial'), 0o555)
    } else await writeFile(join(p.top, 'node_modules/partial'), '')
    if (outcome === 'retry' || outcome === 'readonly') {
      await mkdir(join(other, 'node_modules'), { recursive: true })
      await writeFile(join(other, 'package-lock.json'), await readFile(join(p.top, 'package-lock.json')))
      await writeFile(join(other, 'node_modules/.package-lock.json'), '')
      await run('/bin/cp', '-RP', join(p.top, 'sb'), join(other, 'node_modules/storybook'))
    }
    await mkdir(join(p.top, shared))
    if (outcome === 'linked') {
      await rm(join(p.top, '.yarn'))
      await mkdir(join(p.top, '.yarn/cache'), { recursive: true })
      await writeFile(join(p.top, '.yarn/cache/key'), '')
    }
    realpathSync.native = (path) => {
      const real = native(path)
      if (outcome === 'linked' && path.endsWith('/w/after/.yarn')) interrupted = true
      if (path === join(p.top, 'node_modules')) sawRoot = true
      const reached = outcome === 'partial' ? sawRoot && path.endsWith('/w/after') : path.endsWith('/w/after/packages/a')
      if (outcome !== 'linked' && !interrupted && reached) {
        const moved = outcome === 'partial' ? join(p.top, shared) : p.top
        renameSync(moved, join(p.dir, 'removed'))
        interrupted = true
      }
      return real
    }
    const got = await p.make([p.top, other]).catch(failure) as { why: string; side: string; out: string }
    assert.deepEqual([got.why, got.side], [outcome === 'retry' || outcome === 'readonly' ? 'build' : 'scripts', 'after'], got.out)
    assert.match(got.out, /^clean$/m)
    assert.ok(interrupted)
  } finally {
    realpathSync.native = native
    if (outcome === 'readonly') await chmod(join(p.dir, interrupted ? 'removed' : 'repo', 'node_modules/partial'), 0o755)
    await rm(p.dir, { recursive: true, force: true })
  }
})

for (const outcome of ['clone', 'stop', 'destination', 'lock', 'lock-link', 'silent'] as const) jailTest(`a package copy checks what changed: ${outcome}`, async () => {
  if ('Bun' in globalThis) return // Node's mutable built-in bindings inject the cp diagnostic.
  const p = await madeUp({ story: plain, files: { 'packages/a/package.json': '{}' }, also: `console.log('retried'); process.exit(1)` })
  const other = join(p.dir, 'other')
  const builtins = 'node:module'
  const { createRequire, syncBuiltinESMExports } = (await import(builtins)) as { createRequire: (at: string) => (id: string) => unknown; syncBuiltinESMExports: () => void }
  type Exec = (file: string, args: string[], options: Parameters<typeof execFile>[2], done: Parameters<typeof execFile>[3]) => unknown
  const child = createRequire(import.meta.url)('node:child_process') as { execFile: Exec }
  const real = child.execFile
  const fs = createRequire(import.meta.url)('node:fs/promises') as { lstat: (path: string) => Promise<unknown> }
  const looked = fs.lstat
  const stop = new AbortController()
  const stopped = new Error('stopped')
  const attempted: string[] = []
  let copiedShortTree = false
  try {
    await mkdir(join(p.top, 'node_modules'))
    await mkdir(join(p.top, 'packages/a/node_modules'))
    await writeFile(join(p.top, 'node_modules/.package-lock.json'), '')
    await mkdir(join(other, 'node_modules'), { recursive: true })
    await writeFile(join(other, 'package-lock.json'), await readFile(join(p.top, 'package-lock.json')))
    await writeFile(join(other, 'node_modules/.package-lock.json'), '')
    await run('/bin/cp', '-RP', join(p.top, 'sb'), join(other, 'node_modules/storybook'))
    const nested = join(p.top, 'node_modules/.pnpm/pkg')
    await mkdir(nested, { recursive: true })
    await writeFile(join(nested, 'key'), '')
    if (outcome === 'lock-link') {
      renameSync(join(p.top, 'package-lock.json'), join(p.top, 'same-lock'))
      await symlink('same-lock', join(p.top, 'package-lock.json'))
    }
    if (outcome === 'stop') fs.lstat = (path) => looked(path).finally(() => {
      if (path.endsWith('/w/after/node_modules')) stop.abort(stopped)
    })
    child.execFile = (file, args, options, done) => {
      if (file !== '/bin/cp') return real(file, args, options, done)
      const [source, dest] = args.slice(-2)
      attempted.push(source!)
      if (outcome === 'silent' && !copiedShortTree && source === join(p.top, 'node_modules')) {
        renameSync(join(nested, 'key'), join(p.dir, 'removed'))
        return real(file, args, options, (e, out, err) => {
          copiedShortTree = !e
          done(e, out, err)
        })
      }
      if (outcome === 'lock' && source === join(p.top, 'node_modules')) {
        void writeFile(join(p.top, 'package-lock.json'), '{}').then(
          () => real(file, args, options, done),
          (e: Error) => done(e, '', '')
        )
        return
      }
      if (outcome === 'destination' && source === join(p.top, 'packages/a/node_modules')) {
        void chmod(dirname(dest!), 0o555).then(
          () => done(Object.assign(new Error('cp'), { code: 1 }), '', 'cp: Input/output error'),
          (e: Error) => done(e, '', '')
        )
        return
      }
      if (outcome === 'clone' && source === join(p.top, 'packages/a/node_modules')) {
        renameSync(source, join(p.dir, 'removed'))
        queueMicrotask(() => done(Object.assign(new Error('cp'), { code: 1 }), '', `cp: clonefile failed: ${dest}: No such file or directory\n`))
        return
      }
      return real(file, args, options, done)
    }
    syncBuiltinESMExports()
    const making = p.make([p.top, other], AbortSignal.any([stop.signal, AbortSignal.timeout(150_000)]))
    if (outcome === 'stop') {
      await assert.rejects(making, (e) => e === stopped)
      assert.deepEqual(p.steps, ['files'])
      assert.deepEqual(attempted, [])
    } else {
      const got = await making.catch(failure) as { why: string; side: string; out: string }
      if (outcome === 'destination') {
        assert.equal(got.why, 'files')
        assert.match(got.out, /Input\/output error/)
      } else {
        assert.deepEqual([got.why, got.side], ['build', 'after'], got.out)
        assert.match(got.out, /^retried$/m)
        if (outcome === 'silent') assert.ok(copiedShortTree)
        if (outcome === 'lock-link') assert.ok(attempted.every((path) => path.startsWith(other)))
      }
    }
  } finally {
    child.execFile = real
    fs.lstat = looked
    syncBuiltinESMExports()
    await rm(p.dir, { recursive: true, force: true })
  }
})

jailTest('a link in a checkout is followed to the packages of another checkout, and nowhere else', async () => {
  const place = await folder()
  const p = await madeUp({ story: plain, files: { 'package-lock.json': '{}', 'packages/a/package.json': '{}', 'packages/b/package.json': '{}' }, also: `for (const side of ['before', 'after']) for (const f of ['.pnp.cjs', '.yarn/cache/key', 'packages/a/node_modules/key', 'packages/b/node_modules/key']) try { console.log(side, f, fs.readFileSync(join(dirname(process.cwd()), side, f), 'utf8')) } catch (e) { console.log(side, f, e.code) }
  process.exit(1)` })
  try {
    for (const d of ['keys', 'cache', 'node_modules', 'other']) await mkdir(join(place, d))
    for (const d of ['keys', 'cache', 'node_modules']) await writeFile(join(place, d, 'key'), 'the-secret')
    await writeFile(join(place, 'npmrc'), '// the-secret')
    // Installed in one worktree, linked from the other.
    await mkdir(join(place, 'other/node_modules'))
    await run('/bin/cp', '-RP', join(p.top, 'sb'), join(place, 'other/node_modules/storybook'))
    await writeFile(join(place, 'other/node_modules/.package-lock.json'), '')
    await mkdir(join(p.top, '.yarn'))
    for (const [to, at] of [['other/node_modules', 'node_modules'], ['npmrc', '.pnp.cjs'], ['cache', '.yarn/cache'], ['keys', 'packages/a/node_modules'], ['node_modules', 'packages/b/node_modules']]) await symlink(join(place, to!), join(p.top, at!))
    const got = await p.make([p.top, join(place, 'other')]).catch(failure) as { why: string; out: string }
    assert.equal(got.why, 'build', got.out)
    assert.match(got.out, /^after packages\/b\/node_modules\/key ENOENT$/m)
    assert.equal(/the-secret/.test(got.out), false, got.out)
  } finally {
    await rm(p.dir, { recursive: true, force: true })
    await rm(place, { recursive: true, force: true })
  }
})

// The first command of the project has run: from then on its work folder is a stranger's, and nothing out here may follow what it left there.
// A file: `cp` of macOS 26 writes through such a link, that of macOS 15 and of Linux does not. A folder: every `mkdir` goes through it.
for (const [what, leave] of [
  ['file', (place: string) => `fs.writeFileSync('.pnp.cjs', ''); fs.symlinkSync(${JSON.stringify(join(place, 'made'))}, '../before/.pnp.cjs')`],
  ['folder', (place: string) => `fs.mkdirSync('packages/a/node_modules'); fs.rmSync('../before/packages', { recursive: true }); fs.symlinkSync(${JSON.stringify(place)}, '../before/packages')`]
] as const) jailTest(`a link to a ${what} left by an install leads no copy out of the work folder`, async () => {
  const place = await folder()
  // Yarn starts the program that the commit names.
  const p = await madeUp({ story: plain, files: {
    'package.json': JSON.stringify({ name: 'made-up', private: true, packageManager: 'yarn@4.12.0' }), 'packages/a/package.json': '{}', 'yarn.lock': '__metadata:\n  version: 8\n', '.yarnrc.yml': 'yarnPath: ./own.cjs\n',
    'own.cjs': `const fs = require('fs'); fs.cpSync('sb', 'node_modules/storybook', { recursive: true }); ${leave(place)}`
  } })
  try {
    const got = await p.make().catch(failure)
    assert.deepEqual(await readdir(place), [], 'made outside')
    // Refused, or `cp` put the file in the place of the link; either way the program ran: the Storybook is its work.
    assert.ok(Array.isArray(got) || got.why === 'files', JSON.stringify(got))
  } finally {
    await rm(p.dir, { recursive: true, force: true })
    await rm(place, { recursive: true, force: true })
  }
})
jailTest('the browser takes neither its profile nor its home from the build', async () => {
  const place = await folder()
  const names = ['browser', 'home', 'tmp']
  for (const n of names) await mkdir(join(place, n))
  const p = await madeUp({ story: plain, also: `const work = dirname(dirname(out)); for (const n of ${JSON.stringify(names)}) { fs.rmSync(join(work, n), { recursive: true, force: true }); fs.symlinkSync(join(${JSON.stringify(place)}, n), join(work, n)) }` })
  try {
    assert.equal((await p.make()).length, 1)
    for (const n of names) assert.deepEqual(await readdir(join(place, n)), [], n)
  } finally {
    await rm(p.dir, { recursive: true, force: true })
    await rm(place, { recursive: true, force: true })
  }
})
jailTest('a process that stayed does not reach the next run', async () => {
  // For 40 seconds it writes into the folder of the run it is from, by its name. The next build waits and looks.
  const p = await madeUp({ story: plain, also: `const mine = join(process.cwd(), 'stayed')
  if (process.cwd().endsWith('/after')) await new Promise((r) => setTimeout(r, 4000))
  if (fs.existsSync(mine)) { console.log('REACHED'); process.exit(1) }
  if (process.cwd().endsWith('/before')) spawn('/bin/sh', ['-c', 'for i in $(seq 200); do echo x > "$0"; sleep 0.2; done', join(process.cwd(), '../after/stayed')], { detached: true, stdio: 'ignore' }).unref()` })
  try {
    assert.equal((await p.make()).length, 1)
    const left = (await programs(p.at)).length
    console.log('stayed:', left)
    assert.equal(left > 0, MAC)
    assert.equal((await p.make()).length, 1)
  } finally {
    await rm(p.dir, { recursive: true, force: true })
  }
})
jailTest('of the folder Node is in only Node is read, and none that holds the home folder', async () => {
  const place = await folder()
  const p = await madeUp({ story: plain, also: `const top = dirname(dirname(process.execPath)); console.log('node in', top); try { console.log(fs.readFileSync(join(top, 'etc/npmrc'), 'utf8')) } catch (e) { console.log(e.code) } process.exit(1)` })
  const was = { PATH: process.env.PATH, HOME: process.env.HOME }
  try {
    const real = dirname(dirname(await NODE()))
    for (const d of ['bin', 'etc', 'lib/node_modules']) await mkdir(join(place, d), { recursive: true })
    for (const f of ['bin/node', 'bin/npm', 'lib/node_modules/npm']) await run('/bin/cp', '-RP', join(real, f), join(place, f))
    await writeFile(join(place, 'etc/npmrc'), '//registry.example/:_authToken=the-secret')
    process.env.PATH = `${place}/bin:${was.PATH}`
    const { why, out } = await p.make().catch(failure) as { why: string; out: string }
    assert.equal(why, 'scripts', out)
    assert.ok(out.includes(`node in ${place}\n`), out)
    assert.equal(/the-secret/.test(out), false, out)
    if ('Bun' in globalThis) return // its homedir() is the one it was started with
    process.env.HOME = join(place, 'etc')
    const other = await p.make().catch(failure) as { why: string; out: string }
    assert.ok(other.why === 'node' || /^node in /m.test(other.out), other.out)
    assert.equal(other.out.includes(`node in ${place}\n`), false, other.out)
  } finally {
    Object.assign(process.env, was)
    await rm(p.dir, { recursive: true, force: true })
    await rm(place, { recursive: true, force: true })
  }
})
