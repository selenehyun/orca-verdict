import { execFileSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
const [base = 'origin/main', head = 'HEAD'] = process.argv.slice(2)
const mergeBase = git('merge-base', base, head).trim()
const files = git('diff', '--name-only', '-z', mergeBase, head).split('\0')
const exception = /^README: no change needed[ \t]+[—-][ \t]+[^\s\r\n][^\r\n]*$/im
const contributes = (rev) => JSON.parse(git('show', `${rev}:orca-plugin.json`)).contributes
const userFacing = files.some((path) =>
  /^(editor\/|src\/(cursor\/|i18n\/|(agent-session|format|gh-worker|worker)\.ts$|build\.mjs$)|mcp\/(server\.ts|tools\.ts)$|scripts\/monaco-icons\.css$|vendor\/monaco\/)/.test(path) &&
  !/\.test\.[^.]+$/.test(path)
) || (files.includes('orca-plugin.json') &&
  JSON.stringify(contributes(mergeBase)) !== JSON.stringify(contributes(head)))

if (userFacing && !files.includes('README.md') && !exception.test(git('log', '-1', '--format=%B', head))) {
  let body = process.env.PR_BODY
  if (body === undefined && head === 'HEAD') {
    try {
      body = execFileSync('gh', ['pr', 'view', '--json', 'body', '--jq', '.body'], { encoding: 'utf8', stdio: 'pipe', timeout: 10_000 })
    } catch {
      // A branch without a PR can use the commit trailer.
    }
  }
  if (!exception.test(body ?? '')) {
    console.error('Update README.md for this user-facing change or add “README: no change needed — <reason>” to the latest commit message or PR body.')
    process.exitCode = 1
  }
}
