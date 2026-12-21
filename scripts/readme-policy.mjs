import { execFileSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
const [base = 'origin/main', head = 'HEAD'] = process.argv.slice(2)
const mergeBase = git('merge-base', base, head).trim()
const files = git('diff', '--name-only', '-z', mergeBase, head).split('\0')
const exception = /^README: no change needed(?:[ \t]+[—-][ \t]+\S[^\r\n]*)?[ \t]*$/im
const contributes = (rev) => JSON.parse(git('show', `${rev}:orca-plugin.json`)).contributes
const userFacing = files.some((path) =>
  /^(editor\/|src\/(cursor\/|i18n\/|(agent-session|format|worker)\.ts$|build\.mjs$)|mcp\/(server\.ts|tools\.ts)$)/.test(path) &&
  !/\.test\.[^.]+$/.test(path)
) || (files.includes('orca-plugin.json') &&
  JSON.stringify(contributes(mergeBase)) !== JSON.stringify(contributes(head)))

if (userFacing && !files.includes('README.md') &&
    !exception.test(git('log', '-1', '--format=%B', head)) &&
    !exception.test(process.env.PR_BODY ?? '')) {
  console.error('Update README.md for this user-facing change or add “README: no change needed — <reason>” to the latest commit message or PR body.')
  process.exitCode = 1
}
