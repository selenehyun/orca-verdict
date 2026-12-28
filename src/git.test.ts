import { assert, test } from 'orca/testing'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findCli } from './director'
import { endsGroup, execProgram, findPrograms, outside, spawnCli, starts, gitBytesAt, gitChangedSince, gitDiff, gitFileAt, gitShow, gitWorkingDiff, isSafeRef, parseUnifiedDiff, run } from './git'
import { ownFiles, sideText } from './gh-model'
import { diffTexts, GhError, ghExec } from './github'
import { hostedTest } from './test-jail'
import { makeRepo } from './test-repo'

test('parses a unified diff into files, hunks and line numbers', () => {
  const diff = [
    'diff --git a/a.ts b/a.ts',
    'index 1..2 100644',
    '--- a/a.ts',
    '+++ b/a.ts',
    '@@ -1,3 +1,3 @@ fn',
    ' keep',
    '-old',
    '+new',
    ' --- not a header',
    'diff --git a/gone.ts b/gone.ts',
    'deleted file mode 100644',
    '--- a/gone.ts',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    '-bye',
    '\\ No newline at end of file',
    'diff --git a/new.ts b/new.ts',
    'new file mode 100644',
    '--- /dev/null',
    '+++ b/new.ts',
    '@@ -0,0 +1 @@',
    '+hi',
    ''
  ].join('\n')
  const files = parseUnifiedDiff(diff)
  assert.deepEqual(files.map((f) => f.path), ['a.ts', 'gone.ts', 'new.ts'])
  assert.deepEqual(files.map((f) => f.status), [undefined, 'deleted', 'added'])
  assert.deepEqual(files[0].hunks![0], {
    header: '@@ -1,3 +1,3 @@ fn',
    lines: [
      { type: 'ctx', oldNo: 1, newNo: 1, text: 'keep' },
      { type: 'del', oldNo: 2, text: 'old' },
      { type: 'add', newNo: 2, text: 'new' },
      { type: 'ctx', oldNo: 3, newNo: 3, text: '--- not a header' }
    ]
  })
  assert.deepEqual(files[1].hunks![0].lines, [{ type: 'del', oldNo: 1, text: 'bye' }])
})

test('decodes quoted and spaced paths, and keeps files without text hunks', () => {
  const diff = [
    'diff --git a/b.bin b/b.bin',
    'Binary files a/b.bin and b/b.bin differ',
    'diff --git a/old.ts b/new.ts',
    'rename from old.ts',
    'rename to new.ts',
    'diff --git a/my file.ts b/my file.ts',
    '--- a/my file.ts\t',
    '+++ b/my file.ts\t',
    '@@ -1 +1 @@',
    '+x',
    'diff --git "a/\\355\\225\\234.ts" "b/\\355\\225\\234.ts"',
    '--- "a/\\355\\225\\234.ts"',
    '+++ "b/\\355\\225\\234.ts"',
    '@@ -1 +1 @@',
    '+y'
  ].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff).map((f) => [f.path, f.previousPath, f.hunks!.length, f.note]), [['b.bin', undefined, 0, 'binary'], ['new.ts', 'old.ts', 0, undefined], ['my file.ts', undefined, 1, undefined], ['한.ts', undefined, 1, undefined]])
})

test('a blank context line printed without its space (diff.suppressBlankEmpty) keeps the numbering', () => {
  const diff = ['diff --git a/f b/f', '--- a/f', '+++ b/f', '@@ -1,4 +1,4 @@', ' a', '', ' b', '-c', '+C', ''].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff)[0].hunks![0].lines.map((l) => [l.type, l.oldNo, l.newNo, l.text]), [
    ['ctx', 1, 1, 'a'],
    ['ctx', 2, 2, ''],
    ['ctx', 3, 3, 'b'],
    ['del', 4, undefined, 'c'],
    ['add', undefined, 4, 'C']
  ])
})

test('a file turned into a symlink is one file with both sides, not two with one path', () => {
  const diff = ['diff --git a/f b/f', 'deleted file mode 100644', '--- a/f', '+++ /dev/null', '@@ -1,2 +0,0 @@', '-a', '-b', 'diff --git a/f b/f', 'new file mode 120000', '--- /dev/null', '+++ b/f', '@@ -0,0 +1 @@', '+target', '\\ No newline at end of file', ''].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff), [
    { path: 'f', hunks: [{ header: '@@ -1,2 +1,1 @@', lines: [{ type: 'del', oldNo: 1, text: 'a' }, { type: 'del', oldNo: 2, text: 'b' }, { type: 'add', newNo: 1, text: 'target' }] }] }
  ])
})

test('a file name that starts with U+FEFF keeps it in a quoted path', () => {
  const diff = ['diff --git "a/\\357\\273\\277a.ts" "b/\\357\\273\\277b.ts"', 'similarity index 100%', 'rename from "\\357\\273\\277a.ts"', 'rename to "\\357\\273\\277b.ts"', ''].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff).map((f) => [f.previousPath, f.path]), [['\ufeffa.ts', '\ufeffb.ts']])
})

test('git show tells a file that is not at the ref from one git could not read; a name may start with a backslash', async () => {
  const { root, git } = await makeRepo()
  try {
    await writeFile(join(root, '\\odd.ts'), 'odd\n')
    await writeFile(join(root, 'big.txt'), 'x'.repeat(9 * 1024 * 1024))
    await git('add', '-A')
    await git('update-index', '--add', '--cacheinfo', `160000,${(await git('rev-parse', 'HEAD')).trim()},vendor/lib`) // a submodule
    await git('commit', '-qm', 'odd names')
    assert.equal(await gitShow(root, 'HEAD', '\\odd.ts'), 'odd\n')
    await assert.rejects(gitShow(root, 'HEAD', 'nope.ts'), /git\.noPath/)
    await assert.rejects(gitShow(root, 'HEAD', 'vendor/lib'), /git\.notFile/)
    await assert.rejects(gitShow(root, 'HEAD', 'big.txt'), /git cat-file failed: .*maxBuffer/)
    await assert.rejects(gitShow(root, 'HEAD', '\\..\\x'), /inside the repository/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a shorthand citation resolves a unique path at the reviewed ref, names every match of several, and says when there is none', async () => {
  const { root, git } = await makeRepo()
  try {
    await writeFile(join(root, 'src', 'read.ts'), 'reviewed\n')
    await mkdir(join(root, 'read.ts'))
    await writeFile(join(root, 'read.ts', 'unrelated'), 'other text\n')
    await git('add', '-A')
    await git('commit', '-qm', 'first citation')
    const ref = (await git('rev-parse', 'HEAD')).trim()
    await mkdir(join(root, 'test'))
    await writeFile(join(root, 'test', 'read.ts'), 'other\n')
    await git('add', '-A')
    await git('commit', '-qm', 'second match')
    assert.deepEqual(await gitFileAt(root, ref, 'read.ts', true), { path: 'src/read.ts', text: 'reviewed\n' })
    await assert.rejects(gitShow(root, ref, 'read.ts'), /git\.notFile.*read\.ts/)
    assert.deepEqual(await gitFileAt(root, 'HEAD', 'read.ts', true), { path: 'read.ts', text: '', matches: ['src/read.ts', 'test/read.ts'] })
    await assert.rejects(gitFileAt(root, 'HEAD', 'gone.ts', true), /cited\.none\{"path":"gone\.ts"\}/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

hostedTest('a git, gh or agent CLI that is there but may not run says so, and gives way to the next one', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'denied-')))
  const was = process.env.PATH
  try {
    for (const folder of ['denied', 'good']) await mkdir(join(dir, folder))
    await writeFile(join(dir, 'plain'), '', { mode: 0o644 })
    for (const name of ['git', 'gh', 'claude']) await writeFile(join(dir, 'denied', name), `#!${join(dir, 'plain')}\n`, { mode: 0o755 })
    await writeFile(join(dir, 'good', 'claude'), '#!/bin/sh\n', { mode: 0o755 })
    const code = (PATH: string) => new Promise((ok) => execProgram('git', [], { env: { PATH } }, (e) => ok((e as { code?: unknown } | null)?.code)))
    assert.equal(await code(join(dir, 'denied')), 'EACCES')
    const both = findPrograms('claude', `${join(dir, 'denied')}:${join(dir, 'good')}:${join(dir, 'good')}`)
    assert.deepEqual(both, [join(dir, 'denied', 'claude'), join(dir, 'good', 'claude')])
    assert.deepEqual([await starts(both[0]), await starts(both[1])], [false, true])
    assert.equal(await findCli('', { PATH: `${join(dir, 'denied')}:${join(dir, 'good')}` }), join(dir, 'good', 'claude'))
  } finally {
    process.env.PATH = was
    await rm(dir, { recursive: true, force: true })
  }
})

test('only plain refs reach git', () => {
  for (const ok of ['main', 'HEAD~1', 'feature/x', 'a1b2c3d', 'v1.2.0', 'feature/한글', 'feature/#123-login', 'dependabot/npm/x-1.0+y', '_tmp', 'a,b', 'a&b', 'a!b', 'a%b', 'v=1', '(wip)/x', 'feature/👩‍💻', 'a\u00a0b', 'me@work', 'feature/@x']) assert.ok(isSafeRef(ok), ok)
  for (const bad of ['--output=/tmp/x', '-p', 'a..b', 'a b', '', 'x;rm', '^x', 'a:b', 'a*', 'a?', 'a[b', 'a\nb', 'a\u202eb', '@', '@{-1}', '@{u}', 42]) assert.ok(!isSafeRef(bad), String(bad))
})

test('a kept file emptied, or an empty one filled, is not a deleted nor an added one', () => {
  const diff = ['diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -1 +0,0 @@', '-last', 'diff --git a/b.ts b/b.ts', '--- a/b.ts', '+++ b/b.ts', '@@ -0,0 +1 @@', '+first', ''].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff).map((f) => [f.path, f.status, f.note]), [['a.ts', undefined, 'emptied'], ['b.ts', 'modified', undefined]])
})

hostedTest('a page that closes ends the git it waits for, at each step', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'closes-'))
  // Beside the program, not around it: git is never started from a folder of the checkout it works in.
  const checkout = join(dir, 'checkout'), bin = join(dir, 'bin')
  await mkdir(checkout)
  await mkdir(bin)
  const { PATH } = process.env
  process.env.PATH = `${bin}:${PATH}`
  try {
    for (const [i, step] of ['merge-base', 'ls-tree', 'cat-file'].entries()) {
      // Answers what comes before `step`, and there takes far longer than the test.
      await writeFile(join(bin, 'git'), `#!/bin/sh
case "$*" in
  *' ${step} '*) echo $$ > ${dir}/pid${i}; exec sleep 60;;
  *' merge-base '*) echo ${'a'.repeat(40)};;
  *' ls-tree '*) printf '100644 blob ${'b'.repeat(40)}       2\\ta.css\\0';;
esac
`, { mode: 0o755 })
      const closed = new AbortController()
      // Kept as its answer: a read that fails early is told below, once PATH can be put back.
      const read = gitBytesAt(checkout, 'main...feature', 'a.css', 1000, closed.signal).then(() => 'read', String)
      let pid = 0
      for (let n = 0; n < 500 && !pid; n++) {
        pid = Number(await readFile(join(dir, `pid${i}`), 'utf8').catch(() => ''))
        await new Promise((go) => setTimeout(go, 10))
      }
      closed.abort()
      assert.match(await read, /abort/i)
      const runs = () => { try { return process.kill(pid, 0) } catch { return false } } // 0 only asks
      for (let n = 0; n < 500 && runs(); n++) await new Promise((go) => setTimeout(go, 10))
      assert.ok(pid && !runs(), `${step} has ended`)
    }
  } finally {
    if (PATH === undefined) delete process.env.PATH
    else process.env.PATH = PATH
    await rm(dir, { recursive: true, force: true })
  }
})

hostedTest('git and gh run from a PATH folder named in full, outside the checkout, executable; children get that PATH', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'programs-')))
  const checkout = join(dir, 'checkout')
  const pkg = join(checkout, 'pkg') // a workspace below the repository's top
  const rel = relative(process.cwd(), join(dir, 'rel'))
  const program = async (folder: string, mode = 0o755) => {
    await mkdir(folder, { recursive: true })
    for (const name of ['git', 'gh']) await writeFile(join(folder, name), `#!/bin/sh\necho ${basename(folder)} $PATH\n`, { mode })
  }
  await program(join(dir, 'rel'))
  await program(join(checkout, 'bin'))
  await program(join(dir, 'plain'), 0o644)
  await program(join(dir, 'good'))
  await mkdir(join(dir, 'broken'))
  for (const name of ['git', 'gh']) await writeFile(join(dir, 'broken', name), '#!/nonexistent/sh\n', { mode: 0o755 }) // fails to start, as execvp skips it
  await mkdir(join(dir, 'denied'))
  for (const name of ['git', 'gh']) await writeFile(join(dir, 'denied', name), `#!${join(dir, 'plain', 'git')}\n`, { mode: 0o755 }) // EACCES, not ENOENT: its interpreter may not run
  await mkdir(join(dir, 'later')) // gains git once the first call is done
  await mkdir(join(checkout, '.git'))
  await mkdir(join(checkout, 'links'))
  await mkdir(pkg)
  for (const name of ['git', 'gh']) await symlink(join(dir, 'rel', name), join(checkout, 'links', name)) // named inside, really outside
  const was = process.env.PATH
  const full = [join(checkout, 'bin'), join(checkout, 'links'), join(dir, 'plain'), join(dir, 'later'), join(dir, 'broken'), join(dir, 'denied'), join(dir, 'good')]
  process.env.PATH = ['', rel, ...full].join(':')
  const kept = `${join(dir, 'plain')}:${join(dir, 'later')}:${join(dir, 'broken')}:${join(dir, 'denied')}:${join(dir, 'good')}\n`
  try {
    assert.equal(await run(pkg, ['--version']), `good ${kept}`)
    await writeFile(join(dir, 'later', 'git'), '#!/bin/sh\nkill -TERM $$\n', { mode: 0o755 })
    await assert.rejects(run(pkg, ['--version']), /git --version failed/)
    await rm(join(dir, 'later', 'git'))
    const gh = ghExec(pkg)
    assert.equal((await gh(['--version'])).stdout, `good ${kept}`)
    let checked = false
    const guarded = ghExec(pkg, undefined, () => {
      if (checked) throw new GhError('changed', 'the branch PR choice')
      checked = true
    })
    assert.equal((await guarded(['--version'])).stdout, `good ${kept}`)
    await assert.rejects(guarded(['--version'], undefined, true), /gh.err.changed/)
    await program(join(dir, 'later'))
    assert.equal(await run(pkg, ['--version']), `later ${kept}`)
    assert.equal((await gh(['--version'])).stdout, `later ${kept}`)
    // What the program starts in turn is looked up away from the checkout too; a `\\` ends a Unix folder's name; an empty PATH finds nothing.
    for (const folder of [join(checkout, 'bin'), join(dir, 'good')]) await writeFile(join(folder, 'helper'), `#!/bin/sh\necho helper of ${basename(folder)}\n`, { mode: 0o755 })
    await mkdir(join(dir, 'slash\\'))
    await writeFile(join(dir, 'slash\\', 'git'), '#!/bin/sh\nhelper\n', { mode: 0o755 })
    const out = (PATH: string) => new Promise((ok) => execProgram('git', [], { cwd: pkg, env: { PATH } }, (e, text) => ok(e ? (e as { code?: unknown }).code : text)))
    assert.equal(await out([join(checkout, 'bin'), join(dir, 'slash\\'), join(dir, 'good')].join(':')), 'helper of good\n')
    assert.equal(await out(''), 'ENOENT')
    const given = await new Promise((ok) => execProgram(join(checkout, 'bin', 'gh'), [], { cwd: pkg }, (e) => ok((e as { code?: string } | null)?.code)))
    assert.equal(given, 'ENOENT')
    const tools = fileURLToPath(new URL('../mcp/tools.mjs', import.meta.url))
    const env = await new Promise<string>((ok, no) =>
      execFile(process.execPath, ['-e', `import(${JSON.stringify(tools)}).then(() => process.stdout.write(process.env.PATH))`], { env: { PATH: process.env.PATH } }, (e, out) => (e ? no(e) : ok(out)))
    )
    assert.equal(env, full.join(':'))
  } finally {
    process.env.PATH = was
    await rm(dir, { recursive: true, force: true })
  }
})

test('an agent CLI that lies in the checkout by the time it starts (a link moved) is not started', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'cli-')))
  await mkdir(join(dir, 'repo', '.git'), { recursive: true })
  await writeFile(join(dir, 'repo', 'claude'), `#!/bin/sh\ntouch ${join(dir, 'ran')}\n`, { mode: 0o755 })
  await symlink(join(dir, 'repo', 'claude'), join(dir, 'claude')) // chosen while it pointed outside
  try {
    const why = await new Promise<string>((ok) => {
      const child = spawnCli([join(dir, 'claude')], [], { checkout: join(dir, 'repo') })
      child.on('error', (e: Error) => ok(e.message))
      child.on('exit', () => ok('it ran'))
    })
    assert.match(why, /cli\.inCheckout/)
    await new Promise((ok) => setTimeout(ok, 100))
    assert.equal(await realpath(join(dir, 'ran')).catch(() => 'not run'), 'not run')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

hostedTest('only the group of the child itself is ever signalled, and never one without a number of its own', () => {
  if (process.platform === 'win32') return
  const kill = process.kill
  const hit: unknown[][] = []
  // No signal is sent in this test, whatever the code does.
  process.kill = (...args) => (hit.push(args), true)
  try {
    const ended = (pid: unknown) => {
      const child = { pid: pid as number, kill: () => true, on() {} }
      endsGroup(child)
      return child.kill()
    }
    for (const pid of [undefined, null, 0, -0, 1, -1, -500, 1.5, NaN, Infinity, '500', process.pid]) assert.equal(ended(pid), false, String(pid))
    assert.deepEqual(hit, [])
    assert.equal(ended(499_999_999), true) // above every number a system gives
    assert.deepEqual(hit, [[-499_999_999, 'SIGTERM']])
  } finally {
    process.kill = kill
  }
})

hostedTest('a process group with no member left is not signalled: another program may have its number by then', async () => {
  if (process.platform === 'win32') return
  const kill = process.kill
  for (const when of ['empty as the CLI ends', 'empty a little later', 'empty between the look and the signal']) {
    const later = when !== 'empty as the CLI ends'
    const between = when === 'empty between the look and the signal'
    // The CLI ends and leaves a process in a group of its own that holds the output open: no `close` yet. In the other
    // cases another one stays in the CLI's group until it is ended here.
    const cli = `const { spawn } = require('node:child_process'); const left = (detached, stdio) => { const c = spawn('sleep', ['30'], { detached, stdio }); c.unref(); return c.pid }; console.log(left(true, 'inherit')${later ? `, left(false, 'ignore')` : ''})`
    const child = spawnCli([process.execPath, '-e', cli], [], {})
    let out = ''
    const left = () => out.trim().split(' ').map(Number)
    const alive = (pid: number) => {
      try {
        return kill(pid, 0)
      } catch {
        return false
      }
    }
    try {
      child.stdout.on('data', (d) => (out += d.toString()))
      await new Promise<void>((ok) => child.on('exit', () => setTimeout(ok, 100)))
      const [holder, member] = left()
      assert.ok(alive(holder), 'it still holds the output')
      assert.equal(alive(-child.pid!), later, when)
      if (later) kill(member, 'SIGKILL')
      for (let i = 0; i < 200 && alive(-child.pid!); i++) await new Promise((ok) => setTimeout(ok, 25))
      // Signals to the number are caught here, as a stranger's group would get them. In the first case it has it already.
      const hit: unknown[] = []
      // In the third the look still finds the group, the first signal finds none, and a stranger has the number after that.
      let refused = !between
      process.kill = (pid, signal) => {
        if (pid !== -child.pid! || (signal === 0 && later && !between)) return kill(pid, signal)
        if (signal === 0) return true
        if (!refused) {
          refused = true
          throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
        }
        hit.push(signal)
        return true
      }
      child.kill()
      child.kill()
      assert.ok(refused, 'the signal was refused once')
      assert.deepEqual(hit, [], when)
    } finally {
      process.kill = kill
      for (const pid of left()) if (pid > 1 && alive(pid)) kill(pid, 'SIGKILL')
    }
  }
})

test('a dotfiles repository at home does not turn the checkout guard off', async () => {
  if ('Bun' in globalThis) return // its homedir() is the one it was started with
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'home-')))
  const was = process.env.HOME
  process.env.HOME = dir // os.homedir() reads it
  try {
    await mkdir(join(dir, '.git'))
    await mkdir(join(dir, 'work'))
    assert.deepEqual([outside(join(dir, 'work', 'bin', 'git'), join(dir, 'work')), outside(join(dir, '.local', 'bin', 'git'), join(dir, 'work'))], [false, true])
  } finally {
    was === undefined ? delete process.env.HOME : (process.env.HOME = was)
    await rm(dir, { recursive: true, force: true })
  }
})

test('a diff holds the committed text, not what the text converter of the user makes of it', async () => {
  const { root, git } = await makeRepo()
  try {
    await writeFile(join(root, '.git', 'info', 'attributes'), '*.ts diff=mark\n')
    await git('config', 'diff.mark.textconv', 'sed s/^/converted:/')
    const [file] = await gitDiff(root, 'main', 'feature')
    assert.deepEqual(file.hunks!.flatMap((h) => h.lines.map((l) => `${l.type} ${l.text}`)), ['ctx one', 'del two', 'add TWO', 'ctx three', 'add four'])
    // diff.submodule=diff runs a diff inside the submodule, which --no-textconv does not reach.
    await git('-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', root, 'sub')
    await git('commit', '-qm', 'sub')
    await git('-C', 'sub', 'config', 'diff.mark.textconv', 'sed s/^/converted:/')
    await writeFile(join(root, 'sub', '.git', 'info', 'attributes').replace('sub/.git', '.git/modules/sub'), '*.ts diff=mark\n')
    await git('-C', 'sub', 'checkout', '-q', 'main')
    await git('config', 'diff.submodule', 'diff')
    assert.deepEqual((await gitChangedSince(root, (await git('rev-parse', 'HEAD')).trim())).flatMap((f) => f.hunks!.flatMap((h) => h.lines.map((l) => l.text))).filter((t) => t.includes('converted')), [])
    // A file GitHub sends without a patch is diffed outside any repository: only a global setting reaches it.
    await writeFile(join(root, 'every'), '* diff=mark\n')
    process.env.GIT_CONFIG_COUNT = '2'
    Object.assign(process.env, { GIT_CONFIG_KEY_0: 'core.attributesFile', GIT_CONFIG_VALUE_0: join(root, 'every'), GIT_CONFIG_KEY_1: 'diff.mark.textconv', GIT_CONFIG_VALUE_1: 'sed s/^/converted:/' })
    assert.deepEqual((await diffTexts('two\n', 'TWO\n')).flatMap((h) => h.lines.map((l) => l.text)), ['two', 'TWO'])
  } finally {
    for (const k of ['GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_VALUE_1']) delete process.env[k]
    await rm(root, { recursive: true, force: true })
  }
})

test('a side a file does not have at that commit reads as empty, so a review giving it as \'\' keeps its commit\'s diff', async () => {
  const { root, git } = await makeRepo()
  try {
    await writeFile(join(root, 'src/new.ts'), 'n\n')
    await git('rm', '-q', 'src/a.ts')
    await git('add', '.')
    await git('commit', '-q', '-m', 'add one, delete one')
    const head = (await git('rev-parse', 'HEAD')).trim()
    const real = await gitDiff(root, 'main', head)
    const read = async (side: 'base' | 'head', path: string) => [`${side}:${path}`, await sideText(gitShow(root, side === 'base' ? `main...${head}` : head, path))] as const
    // A new file: no base side.
    const added = real.filter((f) => f.path === 'src/new.ts').map((f) => ({ ...f, content: { base: '', head: 'n\n' } }))
    assert.equal(ownFiles([...added, ...real.filter((f) => f.path !== 'src/new.ts')], real, new Map([await read('base', 'src/new.ts'), await read('head', 'src/new.ts')])), false)
    // A deleted file: no head side.
    const deleted = real.filter((f) => f.path === 'src/a.ts').map((f) => ({ ...f, content: { base: 'one\ntwo\nthree\n', head: '' } }))
    assert.equal(ownFiles([...deleted, ...real.filter((f) => f.path !== 'src/a.ts')], real, new Map([await read('base', 'src/a.ts'), await read('head', 'src/a.ts')])), false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('an untracked file named - is read from the disk, not from standard input', async () => {
  const { root } = await makeRepo()
  try {
    await writeFile(join(root, '-'), 'dash\n')
    const { files } = await gitWorkingDiff(root, '-')
    assert.deepEqual(files.map((f) => [f.path, f.hunks?.[0]?.lines.map((l) => l.text)]), [['-', ['dash']]])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
