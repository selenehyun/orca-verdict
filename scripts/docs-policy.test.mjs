import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

test('the former Korean Explain term is absent from shipped copy and documentation', () => {
  const oldTerm = ['여백', '점'].join(' ')
  const root = new URL('../', import.meta.url)
  const files = execFileSync('git', ['ls-files', 'src/i18n', 'README.md', 'AGENTS.md', 'docs', 'design'], {
    cwd: root, encoding: 'utf8'
  }).trim().split('\n').filter((file) => /\.(md|ts)$/.test(file))
  for (const file of files) assert.ok(!readFileSync(new URL(file, root), 'utf8').includes(oldTerm), file)
})

test('docs skips image-only PRs and checks the review when a PR becomes ready', () => {
  const workflow = readFileSync(new URL('../.github/workflows/docs.yml', import.meta.url), 'utf8')
  const trigger = workflow.match(/^  pull_request:\n((?:^ {4}.*\n)+)/m)?.[1]
  assert.match(trigger ?? '', /^    types: \[opened, synchronize, reopened, edited, ready_for_review\]$/m)
  assert.deepEqual([...trigger.matchAll(/^      - (.+)$/gm)].map((match) => match[1]), [
    'assets/screenshot-dark.png',
    'assets/screenshot-light.png',
    'assets/pr-dark.png',
    'assets/pr-light.png',
    'assets/shots.sha',
  ])
  assert.match(trigger, /^    paths-ignore:$/m)
  assert.match(workflow, /^  ponytail-review:\n    name: ponytail-review\n    if: github\.event_name == 'pull_request' && !github\.event\.pull_request\.draft$/m)
})

test('docs CI and the full check use the shared checks first', () => {
  const workflow = readFileSync(new URL('../.github/workflows/docs.yml', import.meta.url), 'utf8')
  const checkJob = workflow.split(/^  check:\n/m)[1]?.split(/^  [\w-]+:/m)[0].trimEnd()
  assert.equal(checkJob, `    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - name: Run the shared CI checks
        env:
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
          HEAD_SHA: \${{ github.event.pull_request.head.sha }}
          PR_BODY: \${{ github.event.pull_request.body }}
        run: sh scripts/check-ci.sh \${{ github.event_name == 'push' && '--skip-readme-policy' || '' }}`)
  const full = readFileSync(new URL('./check.sh', import.meta.url), 'utf8')
  const firstCheck = full.split('\n').find((line) => /\S/.test(line) && !/^(#|set -e$|export |cd )/.test(line))
  assert.equal(firstCheck, 'sh scripts/check-ci.sh')
})

test('the ponytail-review check requires a visible tick in the PR body', () => {
  const policy = (body) => spawnSync(process.execPath, [join(import.meta.dirname, 'ponytail-review-policy.mjs')], {
    env: { ...process.env, PR_BODY: body }, encoding: 'utf8'
  })
  assert.equal(policy('- [ ] Other check\n- [x] Passed ponytail-review').status, 0)
  assert.equal(policy('* [X] Ran `ponytail-review` on HEAD').status, 0)
  assert.equal(policy('```html\n<!--\n```\n- [x] Passed ponytail-review').status, 0)
  for (const body of [
    '- [ ] Passed ponytail-review',
    '- [x] Other check',
    '',
    '<!--\n- [x] Passed ponytail-review\n-->',
    '<!-- </pre>\n- [x] Passed ponytail-review\n-->',
    '```md\n- [x] Passed ponytail-review\n```',
    '~~~~\n~~~\n- [x] Passed ponytail-review\n~~~~',
    '    - [x] Passed ponytail-review',
    '<pre><code>\n- [x] Passed ponytail-review\n</code></pre>'
  ]) {
    const result = policy(body)
    assert.equal(result.status, 1, body)
    assert.match(result.stderr, /tick the ponytail-review checklist item/)
  }
})

test('README pictures in assets/readme/ need no scene but all their versions; unused, unknown and missing images fail', (t) => {
  const root = join(import.meta.dirname, '..')
  const cwd = mkdtempSync(join(tmpdir(), 'verdict-docs-images-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const path of ['.github', 'README.md', 'AGENTS.md', 'LICENSE', 'orca-plugin.json', 'assets', 'docs', 'examples', 'mcp', 'scripts', 'src', 'vendor']) cpSync(join(root, path), join(cwd, path), { recursive: true })
  const readme = readFileSync(join(cwd, 'README.md'), 'utf8')
  const picture = (path) => {
    mkdirSync(join(cwd, dirname(path)), { recursive: true })
    cpSync(join(root, 'assets/icon.png'), join(cwd, path))
  }
  const check = (image, text = readme) => {
    writeFileSync(join(cwd, 'README.md'), `${text}\n<img src="${image}" alt="Example">\n`)
    return spawnSync(process.execPath, ['scripts/docs.mjs', '--check'], { cwd, encoding: 'utf8' })
  }

  picture('assets/readme/used.png')
  const used = check('assets/readme/used.png')
  assert.equal(used.status, 0, used.stderr)

  picture('assets/readme/unused.png')
  const unused = check('assets/readme/used.png')
  assert.equal(unused.status, 1)
  assert.match(unused.stderr, /^assets\/readme\/unused\.png is used nowhere/m)
  rmSync(join(cwd, 'assets/readme/unused.png'))

  for (const path of ['assets/other.png', 'assets/plugin-page/other.png', 'docs/other.png']) {
    picture(path)
    const other = check(path)
    assert.equal(other.status, 1)
    assert.match(other.stderr, new RegExp(`^${path} has no scene`, 'm'))
    rmSync(join(cwd, path))
  }

  picture('assets/readme/nested/used.png')
  const nested = check('assets/readme/nested/used.png', `${readme}\n<img src="assets/readme/used.png" alt="Example">`)
  assert.equal(nested.status, 0, nested.stderr)
  rmSync(join(cwd, 'assets/readme/nested'), { recursive: true })

  // The line and its file go together, so no link breaks and nothing is left unused.
  for (const [file, lost] of [
    ['hero-light.png', 'light source'],
    ['hero-dark.png', 'dark fallback img'],
    ['ask-light.webp', 'light source'],
    ['ask-dark.webp', 'dark fallback img'],
    ['ask-still-light.png', 'still light source'],
    ['ask-still-dark.png', 'still dark source'],
  ]) {
    const path = join(cwd, 'assets/readme', file)
    rmSync(path)
    const less = check('assets/readme/used.png', readme.split('\n').filter((line) => !line.includes(file)).join('\n'))
    assert.equal(less.status, 1, file)
    assert.match(less.stderr, new RegExp(`^README\\.md: a picture has no ${lost}:`, 'm'))
    cpSync(join(root, 'assets/readme', file), path)
  }

  rmSync(join(cwd, 'assets/pr-dark.png'))
  const undrawn = check('assets/readme/used.png')
  assert.equal(undrawn.status, 1)
  assert.match(undrawn.stderr, /^assets\/pr-dark\.png is missing/m)
})

test('README exceptions and screenshot skip use the committed diff', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'verdict-docs-policy-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
  const put = (file, body) => {
    mkdirSync(join(cwd, dirname(file)), { recursive: true })
    writeFileSync(join(cwd, file), body)
  }
  const commit = (message) => {
    git('add', '.')
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.test', 'commit', '--no-gpg-sign', '-m', message)
    return git('rev-parse', 'HEAD')
  }
  const policy = (base, body = '') => spawnSync(process.execPath,
    [join(import.meta.dirname, 'readme-policy.mjs'), base], { cwd, env: { ...process.env, PR_BODY: body }, encoding: 'utf8' })
  const refresh = (head, base) => execFileSync('sh',
    [join(import.meta.dirname, 'shots/needs-refresh.sh'), head, base], { cwd, encoding: 'utf8' }).trim()

  git('init', '-q', '-b', 'main')
  put('README.md', '# Example')
  put('orca-plugin.json', '{"contributes":{"commands":[]}}')
  put('editor/example.ts', 'export const label = "Old"')
  const base = commit('Initial fixture')
  assert.equal(refresh(base, base), 'false')
  put('docs/reference.md', 'Review reference')
  const docs = commit('Change reference')
  assert.equal(refresh(docs, base), 'false')
  put('editor/example.ts', 'export const label = "New"')
  const ui = commit('Change the UI')
  assert.equal(refresh(ui, base), 'true')
  assert.equal(policy(base).status, 1)
  assert.match(policy(base).stderr, /Update README\.md/)
  assert.equal(policy(base, 'README: no change needed').status, 1)
  assert.equal(policy(base, 'README: no change needed — <reason>').status, 1)
  assert.equal(policy(base, 'README: no change needed — `<reason>` <!-- Replace this -->').status, 1)
  assert.equal(policy(base, 'README: no change needed — Already describes the control').status, 0)
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.test', 'commit', '--no-gpg-sign', '--allow-empty', '-m', 'README: no change needed — Already describes the control')
  assert.equal(policy(base).status, 0)
  put('README.md', '# Current example')
  commit('Describe the new UI')
  assert.equal(policy(base).status, 0)
  put('examples/alternate-format.review', '{}')
  const sample = commit('Update the screenshot fixture')
  assert.equal(refresh(sample, ui), 'true')
  git('update-ref', 'refs/remotes/origin/bot/readme-images-checked', sample)
  assert.equal(execFileSync('sh', [join(import.meta.dirname, 'shots/needs-refresh.sh')], { cwd, encoding: 'utf8' }).trim(), 'false')

  git('config', 'commit.gpgsign', 'false')
  git('init', '-q', '--bare', 'origin.git')
  git('remote', 'add', 'origin', join(cwd, 'origin.git'))
  git('push', '-q', 'origin', 'main')
  const png = readFileSync(join(import.meta.dirname, '../assets/icon.png'))
  for (const image of ['screenshot-dark', 'screenshot-light', 'pr-dark', 'pr-light']) put(`assets/${image}.png`, png)
  put('assets/shots.sha', sample)
  git('add', '--', 'assets')
  const testedTree = git('write-tree')
  put('bin/gh', `#!/bin/sh
case "$1 $2" in
  'pr list')
    if [ -f "$PR_BODY_FILE" ]; then printf '%s\n' 27; fi ;;
  'pr create')
    while [ "$#" -gt 1 ] && [ "$1" != --body-file ]; do shift; done
    [ "$1" = --body-file ] && [ "$#" -eq 2 ] || exit 2
    cp "$2" "$PR_BODY_FILE"
    printf '%s\n' 'https://github.com/test/fixture/pull/27' ;;
  'pr view')
    if [ ! -f "$MERGE_LOG.seen" ]; then
      : > "$MERGE_LOG.seen"
      git rev-parse main
    else
      : > "$MERGE_LOG.synced"
      git rev-parse refs/remotes/origin/bot/refresh-readme-images
    fi ;;
  'pr merge')
    [ -f "$MERGE_LOG.synced" ] || exit 2
    printf '%s\n' "$*" >> "$MERGE_LOG"
    if [ "$4" = --auto ] && [ -n "$MERGE_ERROR" ]; then
      printf '%s\n' "$MERGE_ERROR" >&2
      exit 1
    fi ;;
  *) exit 2 ;;
esac
`)
  chmodSync(join(cwd, 'bin/gh'), 0o755)
  const bodyFile = join(cwd, 'pr-body.md')
  const mergeLog = join(cwd, 'merge.log')
  const publish = (error = '', tree = testedTree) => spawnSync('sh', [join(import.meta.dirname, 'shots/publish-refresh.sh')], {
    cwd, encoding: 'utf8', env: { ...process.env, GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'test/fixture', GITHUB_RUN_ID: '1', IMAGES_CHANGED: 'true', TESTED_TREE: tree, PATH: `${join(cwd, 'bin')}:${process.env.PATH}`, PR_BODY_FILE: bodyFile, MERGE_ERROR: error, MERGE_LOG: mergeLog }
  })
  const result = publish()
  assert.equal(result.status, 0, result.stderr)
  const candidate = git('rev-parse', 'origin/bot/refresh-readme-images')
  assert.equal(git('show', `${candidate}:assets/shots.sha`), sample)
  assert.doesNotMatch(readFileSync(bodyFile, 'utf8'), /ponytail-review/)
  const auto = `pr merge 27 --auto --merge --match-head-commit ${candidate}`
  assert.equal(readFileSync(mergeLog, 'utf8').trim(), auto.replace(' 27 ', ' https://github.com/test/fixture/pull/27 '))
  const unprotected = 'GraphQL: Pull request Protected branch rules not configured for this branch (enablePullRequestAutoMerge)'
  writeFileSync(mergeLog, '')
  const fallback = publish(unprotected)
  assert.equal(fallback.status, 0, fallback.stderr)
  assert.deepEqual(readFileSync(mergeLog, 'utf8').trim().split('\n'), [
    auto,
    `pr merge 27 --merge --match-head-commit ${candidate}`,
  ])
  writeFileSync(mergeLog, '')
  assert.equal(publish(`${unprotected}\nGraphQL: the head commit changed`).status, 1)
  assert.equal(readFileSync(mergeLog, 'utf8').trim(), auto)
  const mismatched = publish('', sample)
  assert.equal(mismatched.status, 1)
  assert.match(mismatched.stderr, /differs from the tree tested/)

  writeFileSync(mergeLog, '')
  put('README.md', '# Unexpected change')
  git('add', '--', 'README.md')
  const extraFile = publish('', git('write-tree'))
  assert.equal(extraFile.status, 1)
  assert.match(extraFile.stderr, /outside the generated README images and assets\/shots\.sha/)
  assert.equal(readFileSync(mergeLog, 'utf8'), '')
})
