import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  'pr list') ;;
  'pr create')
    while [ "$#" -gt 1 ] && [ "$1" != --body-file ]; do shift; done
    [ "$1" = --body-file ] && [ "$#" -eq 2 ] || exit 2
    cp "$2" "$PR_BODY_FILE" ;;
  *) exit 2 ;;
esac
`)
  chmodSync(join(cwd, 'bin/gh'), 0o755)
  const bodyFile = join(cwd, 'pr-body.md')
  const publish = (tree) => spawnSync('sh', [join(import.meta.dirname, 'shots/publish-refresh.sh')], {
    cwd, encoding: 'utf8', env: { ...process.env, GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'test/fixture', GITHUB_RUN_ID: '1', IMAGES_CHANGED: 'true', TESTED_TREE: tree, PATH: `${join(cwd, 'bin')}:${process.env.PATH}`, PR_BODY_FILE: bodyFile }
  })
  const result = publish(testedTree)
  assert.equal(result.status, 0, result.stderr)
  const candidate = git('rev-parse', 'origin/bot/refresh-readme-images')
  assert.equal(git('show', `${candidate}:assets/shots.sha`), sample)
  assert.match(readFileSync(bodyFile, 'utf8'), /^- \[ \] .*ponytail-review/m)
  const mismatched = publish(sample)
  assert.equal(mismatched.status, 1)
  assert.match(mismatched.stderr, /differs from the tree tested/)
})
