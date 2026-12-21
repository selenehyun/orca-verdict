import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { REVIEW_EXT } from '../src/build.mjs'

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

  git('init', '-q')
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
  put(`examples/sample-en${REVIEW_EXT}`, '{}')
  const sample = commit('Update the screenshot fixture')
  assert.equal(refresh(sample, ui), 'true')
  git('update-ref', 'refs/remotes/origin/bot/readme-images-checked', sample)
  assert.equal(execFileSync('sh', [join(import.meta.dirname, 'shots/needs-refresh.sh')], { cwd, encoding: 'utf8' }).trim(), 'false')
})
