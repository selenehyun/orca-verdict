import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'
import { canJail, jailed, memoryOf } from './jail'
import { BROKEN, jailTest, lines, MAC, NODE, text, withPs } from './test-jail'

const place = async () => realpath(await mkdtemp(join(tmpdir(), 'verdict-jail-')))
/** Runs `script` in the jail, with a secret beside its folder. `stop`: after so many ms, or as soon as it is true. `top`: a folder to use again. */
async function inJail(script: (work: string, secret: string) => string, o: { net?: boolean; stop?: number | (() => Promise<boolean>); top?: string; before?(work: string): Promise<void>; after?(work: string): Promise<void> } = {}) {
  const top = o.top ?? await place()
  const work = join(top, 'work')
  for (const d of ['', 'home', 'tmp']) await mkdir(join(work, d), { recursive: true })
  await writeFile(join(top, 'secret'), 'the secret')
  await o.before?.(work)
  const node = await NODE()
  try {
    const by = new AbortController()
    const signal = typeof o.stop === 'number' ? AbortSignal.timeout(o.stop) : by.signal
    if (typeof o.stop === 'function') void until(o.stop, 40_000).then((now) => by.abort(new Error(now ? 'stopped' : 'it never came so far')))
    return await jailed({ work, bins: [dirname(node)], reads: [dirname(dirname(node))], signal }, ['/bin/sh', '-c', `exec 2>&1\n${script(work, join(top, 'secret'))}`], { cwd: work, net: o.net })
  } finally {
    await o.after?.(work)
    if (!o.top) await rm(top, { recursive: true, force: true })
  }
}
const mark = (n: number) => `4${n}.${process.pid}`
/** Leaves its group, its session and its parent, on purpose. */
const away = (command: string) => `node -e 'require("child_process").spawn("/bin/sh", ["-c", process.argv[1]], { detached: true, stdio: "ignore" }).unref()' '${command}'`
const until = async (what: () => Promise<boolean>, ms: number) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await what()) return true
  return false
}

test('the jail and the maker of pictures signal nothing themselves', async () => {
  for (const file of ['./jail.ts', './screen-maker.ts']) assert.equal(/process\.kill|\bpkill|\bkillall|\blsof/.exec(await text(file)), null, file)
})

// These also run with a part of the jail broken on purpose: what is ours may then stay, what is not ours never ends (jailTest).
const mine = (check: () => void) => BROKEN || check()
jailTest('a run that ends takes its group with it', async () => {
  assert.equal(await canJail(), true)
  const m = mark(1)
  const done = await inJail(() => `/bin/sleep ${m} & echo started; exit 3`).catch(() => undefined)
  mine(() => assert.deepEqual(done, { code: 3, out: 'started\n' }))
  const gone = await until(async () => !(await lines(m)), 3000)
  mine(() => assert.ok(gone))
}, true)
jailTest('stopped, it ends at once with its group', async () => {
  const m = mark(2)
  const t = Date.now()
  await assert.rejects(inJail(() => `/bin/sleep ${m} & /bin/sh -c '/bin/sleep ${m}; true'`, { stop: 1500 }), /./)
  mine(() => assert.ok(Date.now() - t < 6000))
  const gone = await until(async () => !(await lines(m)), 3000)
  mine(() => assert.ok(gone))
}, true)
test('its memory is that of its group and of all that descends from it, and of nothing else', () => {
  const rows = [
    [1, 0, 1, 7], [100, 50, 100, 1], [101, 100, 100, 10], // the leader and one of its group
    [102, 101, 102, 100], [103, 102, 102, 1000], // a task of turbo in its own group, and its child
    [104, 1, 100, 10_000], // of the group, its parent is gone
    [200, 50, 200, 5], [201, 1, 102, 5], [50, 1, 50, 5], [NaN]
  ]
  assert.equal(memoryOf(100, rows), 11_111)
  assert.equal(memoryOf(300, rows), 0)
})
jailTest('past its memory it ends with its group, and nothing else does', async () => {
  const m = mark(3)
  // The sizes are the real ones times 100, the groups are the real ones: every group of this machine that is as big would be "past its memory" too.
  const ps = BROKEN === 'ps' ? 'echo "1 0 1 99999999"; echo "0 0 0 99999999"; echo "-1 -1 -1 99999999"; echo "x y z"; /bin/ps -axo pid=,ppid=,pgid= | while read g; do echo "$g 99999999"; done' : `/bin/ps "$@" | awk 'NF == 4 { print $1, $2, $3, $4 * 100; next } { print }'`
  const ended = await withPs(ps, () => inJail(() => `/bin/sleep ${m} & node -e 'globalThis.x = Buffer.alloc(9e7, 1); setTimeout(() => {}, 20000)'`, { stop: 15_000 })).then(() => '', (e: Error) => e.message)
  mine(() => assert.equal(ended, 'memory'))
  const gone = await until(async () => !(await lines(m)), 3000)
  mine(() => assert.ok(gone))
}, true)
jailTest('the memory of a task in a group of its own counts too, as turbo starts them', async () => {
  const ended = await withPs(`/bin/ps "$@" | awk 'NF == 4 { print $1, $2, $3, $4 * 100; next } { print }'`, () => inJail(() =>
    `node -e 'require("child_process").spawn(process.execPath, ["-e", "globalThis.x = Buffer.alloc(9e7, 1); setTimeout(() => {}, 6000)"], { detached: true, stdio: "ignore" })'`, { stop: 15_000 })).then(() => '', (e: Error) => e.message)
  assert.equal(ended, 'memory')
})
/** The signals this process sends while `body` runs: to what, which, and when. Looks (signal 0) are not among them. */
async function signals(body: () => Promise<unknown>) {
  const kill = process.kill
  const sent: { to: number; name: string; at: number }[] = []
  process.kill = (pid, name) => {
    if (name !== 0) sent.push({ to: pid, name: name ?? 'SIGTERM', at: Date.now() })
    return kill.call(process, pid, name)
  }
  try {
    const error = await body().then(() => '', (e: Error) => e.message)
    await new Promise((r) => setTimeout(r, 2500)) // one that comes late
    return { error, sent }
  } finally {
    process.kill = kill
  }
}
const all = async () => ((await promisify(execFile)('/bin/ps', ['-axww', '-o', 'pid=,command='])).stdout as string).split('\n')
jailTest('the number of a child is given back only once its end has been told', async () => {
  const free = (pid: number) => {
    try {
      return process.kill(pid, 0) && false
    } catch {
      return true
    }
  }
  const early: string[] = []
  let gap = 0, seen = 0, told = 0, closed = 0
  for (let round = 0; round < 15; round++) {
    const kids = Array.from({ length: 20 }, (_, i) => {
      const child = spawn('/bin/sh', ['-c', i % 2 ? 'sleep 0.1; exit 3' : 'sleep 0.1; kill -9 $$'], { detached: true, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] })
      const kid = { child, i, freed: 0, told: false }
      child.on('exit', (code, signal) => {
        kid.told = true
        told++
        if (kid.freed) gap = Math.max(gap, Date.now() - kid.freed)
        if (code !== (i % 2 ? 3 : null) || signal !== (i % 2 ? null : 'SIGKILL') || child.exitCode !== code || child.signalCode !== signal) early.push(`told ${code} ${signal}, has ${child.exitCode} ${child.signalCode}`)
      })
      child.on('close', () => closed++)
      return kid
    })
    const look = (when: string) => {
      for (const kid of kids) {
        if (kid.told || !free(kid.child.pid!)) continue
        if (!kid.freed) (kid.freed = Date.now(), seen++)
        // This is what signalled() asks, in the same step.
        if (kid.child.exitCode === null && kid.child.signalCode === null) early.push(when)
      }
    }
    for (const end = Date.now() + 5000; Date.now() < end && kids.some((k) => !k.told);) {
      look('at a timer')
      await null
      look('after a microtask')
      await new Promise((r) => setImmediate(r))
      look('at an immediate')
      // Busy, as when a big file is read: they end while nothing of the event loop runs.
      for (const busy = Date.now() + (round % 3) * 60; Date.now() < busy;) look('in a busy step')
      await new Promise((r) => setTimeout(r, 1))
    }
  }
  await new Promise((r) => setTimeout(r, 500))
  console.log('ends told:', told, 'closed:', closed, 'number free before the end was told:', seen, 'times, at most', gap, 'ms; not seen by exitCode or signalCode:', early.length, [...new Set(early)])
  assert.deepEqual([told, closed, early.length], [300, 300, 0])
})
if (MAC) jailTest('stopped, the shell of the group lives through the first signal, the command hears it, and what is deaf to it ends by the second', async () => {
  const m = mark(5)
  let heard = ''
  const { error, sent } = await signals(() => inJail(() => `(trap '' TERM; exec /bin/sleep ${m}) &
trap 'echo heard > heard; exit' TERM; while :; do /bin/sleep 0.1; done`, { stop: 1500, after: async (work) => { heard = await readFile(join(work, 'heard'), 'utf8') } }))
  assert.ok(error)
  assert.equal(heard, 'heard\n')
  assert.deepEqual(sent.slice(0, 2).map((s) => s.name), ['SIGTERM', 'SIGKILL'])
  // Had the shell gone, the second would have come at once.
  const waited = sent[1]!.at - sent[0]!.at
  assert.ok(waited >= 1900 && waited < 3000, String(waited))
  assert.equal(new Set(sent.map((s) => s.to)).size, 1)
  assert.ok(sent[0]!.to < -1)
  // A third can only be the one at its exit, for what may be left in the group then.
  assert.ok(sent.length <= 3 && sent.slice(2).every((s) => s.name === 'SIGKILL'), JSON.stringify(sent))
  assert.equal(await lines(m), 0)
})
if (MAC) jailTest('the code ends the shell of its group: the run has failed, its group is ended once and nothing is signalled after it', async () => {
  const m = mark(6)
  let late = 0
  for (let i = 0; i < 5; i++) {
    const next = `7${i}.${process.pid}`
    const at = await signals(() => inJail(() => `/bin/sleep ${m} & sleep 1; kill -9 $PPID; /bin/sleep ${next}`, { stop: 6000 }))
    assert.deepEqual([at.error, at.sent.map((s) => s.name)], ['the sandbox ended early', ['SIGKILL']])
    assert.equal(await lines(m), 0)
    late += await lines(next)
  }
  // Only said: the group is signalled once, and what is being started at that very moment can miss it.
  console.log('started while the group ended, and left:', late, 'of 5')
  // In the middle of a stop.
  const { error, sent } = await signals(() => inJail(() => `/bin/sleep ${m} & trap 'kill -9 $PPID' TERM; (trap '' TERM; exec /bin/sleep ${m}) & while :; do /bin/sleep 0.1; done`, { stop: 1500 }))
  assert.ok(error)
  assert.deepEqual(sent.map((s) => s.name), ['SIGTERM', 'SIGKILL'])
  assert.ok(sent[1]!.at - sent[0]!.at < 1500, 'by its exit, not after the wait')
  assert.equal(await lines(m), 0)
})
if (MAC) jailTest('the code signals no process outside its sandbox: not a plain one, not one in another sandbox, not one that stayed from another run', async () => {
  const [first, again] = [await place(), await place()]
  const pidOf = async (m: string) => parseInt((await all()).find((l) => l.trim().endsWith(` /bin/sleep ${m}`)) ?? '')
  const stay = async (m: string, top: string) => (await inJail(() => `${away(`/bin/sleep ${m}; true`)}; sleep 1`, { top }), pidOf(m))
  const plain = spawn('/bin/sleep', ['60'], { stdio: 'ignore' })
  const other = spawn('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny network*)', '/bin/sleep', '60'], { stdio: 'ignore' })
  try {
    const pids = { plain: plain.pid!, other: other.pid!, 'another run': await stay(`30.${process.pid}1`, first), 'another run with the same folders': await stay(`30.${process.pid}2`, again) }
    assert.ok(Object.values(pids).every((p) => p > 1), JSON.stringify(pids))
    const { out } = await inJail(() => `/bin/sleep 9 & kill -TERM $! && echo own
${Object.entries(pids).map(([name, p]) => `for s in 0 TERM KILL; do kill -$s ${p} 2>/dev/null && echo "reached ${name}"; done`).join('\n')}; true`, { top: again })
    const now = (await all()).map((l) => parseInt(l))
    const ended = Object.entries(pids).filter(([, p]) => !now.includes(p)).map(([name]) => name)
    console.log('signalled:', JSON.stringify(out), 'ended:', ended)
    assert.match(out, /^own$/m)
    assert.deepEqual([out.match(/^reached .*/gm), ended], [null, []])
  } finally {
    for (const child of [plain, other]) child.kill()
    for (const top of [first, again]) await rm(top, { recursive: true, force: true })
  }
})

for (const version of ['2.11.17', '2.5.8']) jailTest(`turbo ${version} with a task that does not end by itself: stopped, or past its memory, nothing is left`, async () => {
  const top = await place()
  const repo = join(top, 'repo')
  const m = `${version.startsWith('2.5') ? 50 : 55}.${process.pid}`
  try {
    await mkdir(join(repo, 'app'), { recursive: true })
    await writeFile(join(repo, 'package.json'), JSON.stringify({ name: 'example', private: true, packageManager: 'npm@11.0.0', workspaces: ['app'], devDependencies: { turbo: version } }))
    await writeFile(join(repo, 'turbo.json'), JSON.stringify({ tasks: { slow: { cache: false }, deaf: { cache: false } } }))
    await writeFile(join(repo, 'app/package.json'), JSON.stringify({ name: 'app', version: '1.0.0', scripts: { slow: `/bin/sleep ${m}; true`, deaf: `trap '' TERM INT HUP; /bin/sleep ${m}; true` } }))
    await promisify(execFile)('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: repo } as never)
    const began = async () => (await lines(m)) > 0
    const end = async (task: string, o: Parameters<typeof inJail>[1]) => {
      let work = ''
      const t = Date.now()
      const error = await inJail((w) => ((work = w), `cd repo && node_modules/.bin/turbo run ${task}`), { ...o, before: async (w) => void (await promisify(execFile)('/bin/cp', ['-RP', repo, join(w, 'repo')])) }).then((r) => `ended by itself: ${r.out}`, (e: Error) => e.message)
      const rest = (await all()).filter((l) => l.includes(work) || l.includes(m))
      console.log(task, error, Date.now() - t, 'ms in all, left:', rest.map((l) => l.trim().replace(work, '')))
      return { error, left: rest.length }
    }
    const stops = []
    for (let i = 0; i < 5; i++) stops.push(await end('slow', { stop: began }))
    // Past its memory as soon as the task runs.
    const ps = `if /bin/ps -axo command= | grep -qx '/bin/sleep ${m}'; then /bin/ps "$@" | awk 'NF == 4 { print $1, $2, $3, $4 * 1000; next } { print }'; else /bin/ps "$@"; fi`
    for (let i = 0; i < 3; i++) stops.push(await withPs(ps, () => end('slow', {})))
    console.log(`turbo ${version}: left after`, stops.filter((s) => s.left).length, 'of', stops.length)
    // Only said on macOS: a task that is deaf to every request to end, in a group turbo gave it.
    const deaf = await end('deaf', { stop: began })
    assert.deepEqual(stops, [...Array(5).fill({ error: 'stopped', left: 0 }), ...Array(3).fill({ error: 'memory', left: 0 })])
    assert.equal(deaf.error, 'stopped')
    if (!MAC) assert.equal(deaf.left, 0)
  } finally {
    await rm(top, { recursive: true, force: true })
  }
})
jailTest('a process that leaves its group on purpose: Linux ends it, macOS lets it stay until it is done', async () => {
  const m = [`8.${process.pid}1`, `8.${process.pid}2`]
  const code = (await inJail(() => `${away(`/bin/sleep ${m[0]}; true`)}; sleep 1`).catch(() => undefined))?.code
  mine(() => assert.equal(code, 0))
  const left = await lines(m[0]!)
  await assert.rejects(inJail(() => `${away(`/bin/sleep ${m[1]}; true`)}; /bin/sleep 60`, { stop: 2000 }), /./)
  const stopped = await lines(m[1]!)
  console.log('left behind on purpose:', left, stopped)
  mine(() => assert.deepEqual([left, stopped], MAC ? [1, 1] : [0, 0]))
}, true)
jailTest('Verdict ends in the middle: Linux ends the run, on macOS it goes on to its end and no further', async () => {
  const m = `9.${process.pid}`
  const top = await realpath(await mkdtemp(join(tmpdir(), 'verdict-jail-')))
  for (const d of ['home', 'tmp']) await mkdir(join(top, d))
  const owner = spawn(process.execPath, [...('Bun' in globalThis ? [] : [...process.execArgv.filter((a) => !a.startsWith('--test')), '--input-type=module']), '-e', `const { jailed } = await import(${JSON.stringify(new URL('./jail.ts', import.meta.url).href)})
await jailed({ work: ${JSON.stringify(top)}, bins: [], reads: [], signal: new AbortController().signal }, ['/bin/sh', '-c', '/bin/sleep ${m}; true'], { cwd: ${JSON.stringify(top)} })`], { env: { ...process.env, NODE_TEST_CONTEXT: undefined }, stdio: ['ignore', 'inherit', 'inherit'] })
  const began = await until(async () => (await lines(m)) === 1, 8000)
  owner.kill('SIGKILL')
  mine(() => assert.ok(began))
  await new Promise((r) => setTimeout(r, 1000))
  const now = await lines(m)
  console.log('after the end of Verdict:', now)
  mine(() => assert.equal(now, MAC ? 1 : 0))
  const gone = await until(async () => !(await lines(m)), 12_000)
  mine(() => assert.ok(gone))
}, true)

jailTest('code in the jail writes in its folder, reads nothing of the person and signals no other program', async () => {
  process.env.VERDICT_TEST_TOKEN = 'a-token'
  try {
    const { code, out } = await inJail((work, secret) => `echo made > ${work}/file && cat ${work}/file
cat ${secret}; ln -s ${secret} link; cat link; ls "${process.env.HOME}"; echo x > ${secret}
env; ps eww -p ${process.pid}; ${MAC ? 'security list-keychains; open -g /System/Library/CoreServices;' : `cat /proc/${process.pid}/environ;`} kill -0 ${process.pid} && echo can-signal
echo end`)
    assert.equal(code, 0)
    assert.match(out, /^made\n/)
    assert.match(out, /end\n$/)
    assert.equal(/the secret|a-token|login\.keychain/.test(out), false, out)
    // On Linux it sees other numbers: its own first process has number 1.
    if (MAC) assert.equal(/can-signal/.test(out), false, out)
  } finally {
    delete process.env.VERDICT_TEST_TOKEN
  }
})

if (MAC) jailTest('the second name of the disk opens nothing', async () => {
  const { out } = await inJail((_, secret) => `cat /System/Volumes/Data${secret}`)
  console.log('/System/Volumes/Data:', /the secret/.test(out) ? 'READ' : 'refused', BROKEN)
  mine(() => assert.equal(/the secret/.test(out), false, out))
}, true)

jailTest('global settings of the computer are not read', async () => {
  // The job makes this file (jail.yml).
  assert.match(await readFile('/usr/local/etc/verdict-secret', 'utf8'), /the secret/)
  const { out } = await inJail(() => 'cat /usr/local/etc/verdict-secret; echo end')
  assert.match(out, /end\n$/)
  assert.equal(/the secret/.test(out), false, out)
})

jailTest('the build reaches no server, and an install none of this computer', async () => {
  let asked = 0
  const server = createServer((_, r) => (asked++, r.writeHead(200).end()))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const curl = (url: string) => `/usr/bin/curl -sS -g --max-time 8 -o /dev/null ${url}; echo "curl $?"`
  try {
    const { out } = await inJail(() => [`http://127.0.0.1:${server.address().port}/`, 'https://registry.npmjs.org/'].map(curl).join('\n'))
    assert.equal((out.match(/^curl [1-9]/gm) ?? []).length, 2, out)
    assert.equal(asked, 0)
    const { out: installs } = await inJail(() => curl('https://registry.npmjs.org/'), { net: true })
    assert.match(installs, /^curl 0$/m)
    if (!MAC) return // there the network of an install is the computer's own
    // verdict-inside.example is 127.0.0.1 in the job's /etc/hosts.
    const inside = ['127.0.0.1', 'localhost', '[::1]', '[::ffff:127.0.0.1]', '169.254.169.254', 'verdict-inside.example']
    const { out: refused } = await inJail(() => [...inside.map((h) => curl(`https://${h}/`)), curl(`http://127.0.0.1:${server.address().port}/`)].join('\n'), { net: true })
    assert.equal((refused.match(/response 403/g) ?? []).length, inside.length, refused)
    assert.equal((refused.match(/^curl [1-9]/gm) ?? []).length, inside.length + 1, refused)
    assert.equal(asked, 0)
    // The door of a run is for that run: another process that knows its port has not its word.
    const { out: strange } = await inJail(() => `${curl('https://registry.npmjs.org/')}; HTTPS_PROXY= https_proxy= /usr/bin/curl -sS --max-time 8 -x "http://127.0.0.1:\${HTTPS_PROXY##*:}" -o /dev/null https://registry.npmjs.org/`, { net: true })
    assert.match(strange, /^curl 0\n[^]*response 403/, strange)
  } finally {
    server.close()
  }
})

if (MAC) jailTest('a package gets through the door of an install to its last byte, also when it is read slowly', async () => {
  // By HTTP/1.1 the server closes first, which is when the end was lost. curl says 18 for one that is cut.
  const { out } = await inJail(() => `for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16; do
  (/usr/bin/curl -sS --http1.1 --max-time 40 --limit-rate 3M -H 'Connection: close' -o /dev/null https://registry.npmjs.org/typescript/-/typescript-5.6.3.tgz; echo "curl $?") &
done; wait`, { net: true })
  assert.equal((out.match(/^curl 0$/gm) ?? []).length, 16, out)
})

jailTest('a process that left during an install has no network after it', async () => {
  let said = ''
  await inJail((work) => `${away(`for i in 1 2 3 4 5 6 7 8 9 10 11 12; do /usr/bin/curl -s --max-time 4 -o /dev/null https://registry.npmjs.org/; echo $? >> ${work}/net; /bin/sleep 0.5; done`)}
until grep -q 0 net 2>/dev/null; do /bin/sleep 0.1; done`, {
    net: true, stop: 20_000,
    after: async (work) => {
      const before = (await readFile(join(work, 'net'), 'utf8')).length
      await new Promise((r) => setTimeout(r, 6000))
      said = (await readFile(join(work, 'net'), 'utf8')).slice(before)
    }
  })
  console.log('after the install:', JSON.stringify(said))
  // The first may have been under way.
  assert.equal(/^0$/m.test(said.split('\n').slice(1).join('\n')), false, said)
  assert.equal(said.split('\n').length > 3, MAC, 'it stays on macOS only')
})

if (MAC) jailTest('its processor time is limited', async () => {
  const { out } = await inJail(() => 'ulimit -t; ulimit -t 7200; ulimit -t', { stop: 5000 })
  assert.equal((out.match(/^3600$/gm) ?? []).length, 2, out)
  const { out: spun } = await inJail(() => `ulimit -t 2; node -e 'for (;;);'; echo "ended $?"`, { stop: 40_000 })
  assert.match(spun, /ended [1-9]/)
})
