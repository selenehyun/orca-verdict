import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'

const binary = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

test('a stopped Chrome leaves no process behind on macOS', { skip: process.platform !== 'darwin' || !existsSync(binary) }, async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'verdict-chrome-test-'))
  // A process group and a crash folder of its own tell its processes from those of every other Chrome.
  const chrome = spawn('sh', ['scripts/shots/chrome.sh', '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
    { stdio: 'ignore', detached: true, env: { ...process.env, BREAKPAD_DUMP_LOCATION: join(profile, 'crash') } })
  const exited = once(chrome, 'exit')
  process.on('exit', () => chrome.kill())
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
  const own = () => execFileSync('ps', ['-axww', '-o', 'pid=,pgid=,stat=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
    .map((line) => /^ *(\d+) +(\d+) +(\S+) +(.*)$/.exec(line))
    .filter((p) => p && !p[3].startsWith('Z') && (Number(p[2]) === chrome.pid || p[4].includes(profile)))
  t.after(() => {
    for (const [, pid] of own()) try { process.kill(Number(pid), 'SIGKILL') } catch {}
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  })
  await sleep(21_000) // Chrome wakes the updater 19 s after its start
  assert.ok(own().some((p) => p[4].includes('chrome_crashpad_handler')), 'Chrome and its crash handler run')
  chrome.kill()
  await exited
  for (let i = 0; i < 25 && own().length; i++) await sleep(200)
  assert.deepEqual(own().map((p) => p[4]), [])
})
