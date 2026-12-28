// Test helper (not loaded by Orca): what starts a real run of a pull request's code, or touches how one is ended, runs only on
// a machine GitHub made for the job (.github/workflows/jail.yml). A mistake here could end programs that are not ours.
import { execFile, spawn } from 'node:child_process'
import { chmod, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { assert, test as plain } from 'orca/testing'

/** Its types leave out what it takes from node:test. */
const test = plain as unknown as (name: string, options: { skip: string | false }, body: () => Promise<void>) => void

const E = process.env
export const MAC = process.platform === 'darwin'
const hosted = E.GITHUB_ACTIONS === 'true' && E.RUNNER_ENVIRONMENT === 'github-hosted'
// On another runner of GitHub Actions too: skipped there, the tests would run nowhere and the check would be green.
if ((E.JAIL_JOB || E.GITHUB_ACTIONS === 'true') && !hosted) throw new Error('These tests are only for a machine GitHub made for the job: .github/workflows/jail.yml')
/** A test that ends a process or a group, or where one wrong line of `make` would: elsewhere it is reported as skipped. */
export const hostedTest = (name: string, body: () => Promise<void>) => test(name, { skip: !hosted && 'only on a GitHub-hosted runner' }, body)
/** The part broken on purpose in this run (scripts/jail-broken.sh): then our own cleanup may fail, a program that is not ours may not end. */
export const BROKEN = E.JAIL_BROKEN ?? ''

const sh = async (file: string, ...args: string[]) => (await promisify(execFile)(file, args)).stdout as string
/** A process by its number and when it began; '' when it is gone. The system's `ps`, whatever is first on PATH. */
const look = (pid: number) => sh('/bin/ps', '-o', 'pid=,lstart=', '-p', String(pid)).then((x) => x.trim(), () => '')
/** Node, for what runs in the jail: Verdict itself may run in Bun. */
export const NODE = async () => realpath((await sh('node', '-p', 'process.execPath')).trim())
export const lines = async (mark: string) => (await sh('/bin/ps', '-axo', 'command=')).split('\n').filter((l) => l.trim() === `/bin/sleep ${mark}`).length

/** Programs that are not ours: one in the group of this test, one in its own, one whose parent is number 1, and all that runs
 *  for this user. `check` fails when one of the three, or a parent of this test, is gone. */
async function bystanders() {
  const [near, away] = [false, true].map((detached) => spawn('/bin/sleep', ['900'], { detached, stdio: 'ignore' }))
  const orphan = Number(await sh('/bin/sh', '-c', '/bin/sleep 900 >/dev/null 2>&1 & echo $!'))
  const pids = [near!.pid!, away!.pid!, orphan]
  for (let pid = process.pid; pid > 1;) (pids.push(pid), (pid = Number(await sh('/bin/ps', '-o', 'ppid=', '-p', String(pid)))))
  const known = await Promise.all(pids.map(look))
  assert.ok(known.every(Boolean), 'they run')
  const all = async () => (await sh('/bin/ps', '-axo', 'pid=,comm=')).split('\n').map((l) => l.trim())
  const before = await all()
  return async () => {
    assert.deepEqual(await Promise.all(pids.map(look)), known, 'a program that is not ours was ended')
    for (const child of [near!, away!]) child.kill() // these two alone, by their own handles: they would keep the test open
    const now = new Set(await all())
    console.log('ended meanwhile, of all on this machine:', before.filter((l) => !now.has(l) && !/ (\/bin\/)?ps$/.test(l)).join(', ') || 'none')
  }
}
/** A test of a real run: elsewhere it is reported as skipped, and in the job that fails the run (scripts/jail-test.sh). */
export const jailTest = (name: string, body: () => Promise<void>, always = false) => {
  if (BROKEN && !always) return // not a test of that run
  test(name, { skip: !(hosted && E.JAIL_JOB) && 'only in .github/workflows/jail.yml' }, async () => {
    const check = await bystanders()
    try {
      await body()
    } finally {
      await new Promise((r) => setTimeout(r, 1000))
      await check()
    }
  })
}
/** Puts a `ps` of ours first on PATH for `body`. */
export async function withPs<T>(script: string, body: () => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-ps-'))
  await writeFile(join(dir, 'ps'), `#!/bin/sh\n${script}\n`)
  await chmod(join(dir, 'ps'), 0o755)
  const path = E.PATH
  E.PATH = `${dir}:${path}`
  try {
    return await body()
  } finally {
    E.PATH = path
  }
}
export const text = (path: string) => readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
