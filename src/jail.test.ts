import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { assert, test } from 'orca/testing'
import { canJail, jailed } from './jail'
import { BROKEN, jailTest, lines, MAC, text, withPs } from './test-jail'

/** Runs `script` in the jail, with a secret beside its folder. */
async function inJail(script: (work: string, secret: string) => string, o: { net?: boolean; stop?: number; after?(work: string): Promise<void> } = {}) {
  const top = await realpath(await mkdtemp(join(tmpdir(), 'verdict-jail-')))
  const work = join(top, 'work')
  for (const d of ['', 'home', 'tmp']) await mkdir(join(work, d))
  await writeFile(join(top, 'secret'), 'the secret')
  const node = await realpath(process.execPath)
  try {
    const signal = o.stop ? AbortSignal.timeout(o.stop) : new AbortController().signal
    return await jailed({ work, bins: [dirname(node)], reads: [dirname(dirname(node))], signal }, ['/bin/sh', '-c', `exec 2>&1\n${script(work, join(top, 'secret'))}`], { cwd: work, net: o.net })
  } finally {
    await o.after?.(work)
    await rm(top, { recursive: true, force: true })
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
jailTest('past its memory it ends with its group, and nothing else does', async () => {
  const m = mark(3)
  // The sizes are the real ones times 100, the groups are the real ones: every group of this machine that is as big would be "past its memory" too.
  const ps = BROKEN === 'ps' ? 'echo "1 99999999"; echo "0 99999999"; echo "-1 99999999"; echo "x y z"; /bin/ps -axo pgid= | while read g; do echo "$g 99999999"; done' : `/bin/ps "$@" | awk 'NF == 2 { print $1, $2 * 100; next } { print }'`
  const ended = await withPs(ps, () => inJail(() => `/bin/sleep ${m} & node -e 'globalThis.x = Buffer.alloc(9e7, 1); setTimeout(() => {}, 20000)'`, { stop: 15_000 })).then(() => '', (e: Error) => e.message)
  mine(() => assert.equal(ended, 'memory'))
  const gone = await until(async () => !(await lines(m)), 3000)
  mine(() => assert.ok(gone))
}, true)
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
  const owner = spawn(process.execPath, [...process.execArgv.filter((a) => !a.startsWith('--test')), '--input-type=module', '-e', `const { jailed } = await import(${JSON.stringify(new URL('./jail.ts', import.meta.url).href)})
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
env; ps eww -p ${process.pid}; ${MAC ? 'security list-keychains; open -g /System/Library/CoreServices;' : `cat /proc/${process.pid}/environ;`} kill -0 ${process.pid} && echo can-signal; kill -0 $PPID && echo can-signal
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

jailTest('of a folder only the files named can be read, a link among them too', async () => {
  const top = await realpath(await mkdtemp(join(tmpdir(), 'verdict-node-')))
  try {
    for (const d of ['bin', 'lib', 'etc', 'work', 'work/home', 'work/tmp']) await mkdir(join(top, d))
    await writeFile(join(top, 'lib/tool'), 'the tool')
    await symlink('../lib/tool', join(top, 'bin/tool'))
    await writeFile(join(top, 'etc/npmrc'), 'the secret')
    const { out } = await jailed({ work: join(top, 'work'), bins: [], reads: [join(top, 'bin/tool'), join(top, 'lib/tool')], signal: new AbortController().signal }, ['/bin/sh', '-c', `exec 2>&1; cat ${top}/bin/tool ${top}/etc/npmrc`], { cwd: join(top, 'work') })
    assert.match(out, /^the tool/)
    assert.equal(/the secret/.test(out), false, out)
  } finally {
    await rm(top, { recursive: true, force: true })
  }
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
