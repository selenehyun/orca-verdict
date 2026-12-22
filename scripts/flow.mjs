// Without arguments, run only before a release. Uses this computer's Codex login and spends tokens.
// --question-progress uses a seeded checkout and local MCP calls for PR checks.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { REVIEW_EXT } from '../src/build.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const progress = process.argv.includes('--question-progress')
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'verdict-flow-')))
try {
  const { files } = JSON.parse(readFileSync(join(root, 'scripts/shots/sandbox-pr1-finding' + REVIEW_EXT), 'utf8'))
  const sandbox = join(temp, 'verdict-sandbox')
  mkdirSync(sandbox)
  const env = { ...process.env }
  for (const key of execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' }).trim().split('\n')) delete env[key]
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false',
    '-c', 'user.name=Verdict flow', '-c', 'user.email=flow@example.invalid', ...args], {
    cwd: sandbox, timeout: 30_000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' }
  }).trim()
  git('init', '-q', '-b', 'flow')
  // Complete the unchanged tails beyond the recorded diff so checkout.ts has working imports.
  const tails = {
    'src/cart.ts': 'export function tax(total: number): number { return total * 0.1 }\n',
    'src/text.ts': '  return n === 1 ? word : word + "s"\n}\n'
  }
  // The binary is represented only by its recorded diff card.
  for (const side of ['oldNo', 'newNo']) {
    for (const file of files) {
      const path = join(sandbox, side === 'oldNo' ? file.previousPath ?? file.path : file.path)
      const lines = file.hunks.flatMap((h) => h.lines).filter((line) => line[side] != null)
      if (!lines.length) continue
      assert.ok(lines.every((line, i) => line[side] === i + 1), 'incomplete text fixture: ' + file.path)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, lines.map((line) => line.text).join('\n') + '\n' + (tails[file.path] ?? ''))
    }
    git('add', '-A')
    git('commit', '-qm', side)
    if (side === 'oldNo') { git('branch', 'flow-base'); git('rm', '-qr', '--', '.') }
  }
  git('remote', 'add', 'origin', 'https://github.com/selenehyun/verdict-sandbox.git')
  const out = join(temp, 'shots')
  execFileSync('sh', ['scripts/shots/build.sh'], { cwd: root, stdio: 'inherit', env: { ...process.env, SHOTS_DIR: out } })
  execFileSync('npx', ['-y', 'esbuild@0.28.2', 'src/worker.ts', '--bundle', '--platform=node', '--format=esm', '--log-level=error', '--outfile=' + join(out, 'worker.mjs')], { cwd: root, stdio: 'inherit' })
  const home = join(temp, 'home')
  mkdirSync(home)
  const auth = env.CODEX_HOME ? resolve(env.CODEX_HOME) : join(userInfo().homedir, '.codex')
  delete env.CODEX_HOME
  delete env.ORCA_PLUGIN_TEST_ROOT
  delete env.VERDICT_SKIP_MCP_POINTER
  const run = spawnSync(process.execPath, ['scripts/shots/real.mjs', 'quiet', 'sandbox-pr1-finding', 'unified', 'flow'], {
    cwd: root, stdio: 'inherit', env: {
      ...env, HOME: home, USERPROFILE: home, ORCA_USER_DATA_PATH: home, VERDICT_FLOW_CODEX_HOME: auth,
      VERDICT_FLOW: temp, VERDICT_FLOW_PROGRESS: progress ? '1' : '', SHOTS_DIR: out, GH: 'checkout', LOC: 'en', REAL_DIRECTOR: ''
    }
  })
  if (run.error) throw run.error
  process.exitCode = run.status ?? 1
} catch (e) {
  console.error('Step | Result | Failing log lines\nSetup | FAIL | ' + e.message.replaceAll('\n', ' '))
  process.exitCode = 1
} finally {
  rmSync(temp, { recursive: true, force: true })
}
