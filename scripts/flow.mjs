// Real-use regression of a recorded verdict-sandbox checkout. The agent spends tokens.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'verdict-flow-')))
try {
  const { pr } = JSON.parse(readFileSync(join(root, 'scripts/shots/sandbox-pr1.rec.json'), 'utf8'))
  const sandbox = join(temp, 'verdict-sandbox')
  mkdirSync(sandbox)
  const env = { ...process.env }
  for (const key of execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8' }).trim().split('\n')) delete env[key]
  // Only this read-only fetch uses the caller's git authentication. The worker and launcher run below.
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: sandbox, timeout: 30_000, stdio: ['ignore', 'ignore', 'pipe'], env: { ...env, GIT_TERMINAL_PROMPT: '0' }
  })
  git('init', '-q')
  git('fetch', '-q', 'https://github.com/selenehyun/verdict-sandbox.git', pr.baseSha, pr.headSha)
  git('remote', 'add', 'origin', 'https://github.com/selenehyun/verdict-sandbox.git')
  git('checkout', '-q', '-b', 'flow', pr.headSha)
  const out = join(temp, 'shots')
  execFileSync('sh', ['scripts/shots/build.sh'], { cwd: root, stdio: 'inherit', env: { ...process.env, SHOTS_DIR: out } })
  execFileSync('npx', ['-y', 'esbuild@0.28.2', 'src/worker.ts', '--bundle', '--platform=node', '--format=esm', '--log-level=error', '--outfile=' + join(out, 'worker.mjs')], { cwd: root, stdio: 'inherit' })
  const home = join(temp, 'home')
  mkdirSync(home)
  const auth = env.CODEX_HOME ?? join(homedir(), '.codex')
  delete env.CODEX_HOME
  delete env.ORCA_PLUGIN_TEST_ROOT
  delete env.VERDICT_SKIP_MCP_POINTER
  const run = spawnSync(process.execPath, ['scripts/shots/real.mjs', 'quiet', 'sandbox-pr1-finding', 'unified', 'flow'], {
    cwd: root, stdio: 'inherit', env: {
      ...env, HOME: home, USERPROFILE: home, ORCA_USER_DATA_PATH: home, VERDICT_FLOW_CODEX_HOME: auth,
      VERDICT_FLOW: temp, SHOTS_DIR: out, GH: 'checkout', LOC: 'en', REAL_DIRECTOR: ''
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
