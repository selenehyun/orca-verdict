import { execFileSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
const [base = 'origin/main', head = 'HEAD'] = process.argv.slice(2)
const mergeBase = git('merge-base', base, head).trim()
const files = git('diff', '--name-only', '-z', mergeBase, head).split('\0')
const hasReason = (text) => [...text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/^README: no change needed[ \t]+[—-][ \t]+([^\r\n]+)$/gim)]
  .some(([, reason]) => {
    const plain = reason.replace(/[`*_]/g, '').trim()
    return plain && plain.toLowerCase() !== '<reason>'
  })
const contributes = (rev) => JSON.parse(git('show', `${rev}:orca-plugin.json`)).contributes
const userFacing = files.some((path) =>
  /^(editor\/|src\/|mcp\/(server\.ts|tools\.ts)$|scripts\/monaco-icons\.css$|vendor\/monaco\/)/.test(path) &&
  !/\.test\.[^.]+$/.test(path)
) || (files.includes('orca-plugin.json') &&
  JSON.stringify(contributes(mergeBase)) !== JSON.stringify(contributes(head)))

const documentsChange = () => {
  const patch = git('diff', '--no-ext-diff', '--no-textconv', '--find-renames', '--diff-filter=AMR',
    '--ignore-blank-lines', '--ignore-space-at-eol', '--unified=0', mergeBase, head, '--',
    'README.md', ':(glob)docs/features/*.md')
  return /^@@ /m.test(patch)
}
if (userFacing && !documentsChange() && !hasReason(git('log', '-1', '--format=%B', head))) {
  let body = process.env.PR_BODY
  if (body === undefined && head === 'HEAD') {
    try {
      body = execFileSync('gh', ['pr', 'view', '--json', 'body', '--jq', '.body'], { encoding: 'utf8', stdio: 'pipe', timeout: 10_000 })
    } catch {
      // A branch without a PR can use the commit trailer.
    }
  }
  if (!hasReason(body ?? '')) {
    console.error('Update README.md or a feature page for this user-facing change or add “README: no change needed — <reason>” to the latest commit message or PR body.')
    process.exitCode = 1
  }
}
