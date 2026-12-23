import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

test('the shot launcher disables macOS Chrome code-sign clones', () => {
  const args = execFileSync('sh', ['scripts/shots/chrome.sh'], {
    encoding: 'utf8', env: { ...process.env, CHROME: '/bin/echo' }
  }).trim().split(' ')
  assert.ok(args.includes('--disable-features=MacAppCodeSignClone'))
})

test('the installed and dev PR menus open empty files in their own custom editor', (t) => {
  const installed = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  const temp = mkdtempSync(join(tmpdir(), 'verdict-dev-test-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const out = execFileSync(process.execPath, ['scripts/dev.mjs', '--temp'], {
    encoding: 'utf8', env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp }
  }).trim()
  assert.equal(dirname(out), temp)
  const dev = JSON.parse(readFileSync(join(out, 'orca-plugin.json'), 'utf8'))
  for (const [manifest, extension, title] of [
    [installed, '.orcapr', 'Open GitHub pull request…'],
    [dev, '.devorcapr', 'Dev Open GitHub pull request…']
  ]) {
    const { newFiles, customEditors } = manifest.contributes
    const menu = newFiles?.find((entry) => entry.title === title)
    assert.equal(menu?.extension, extension)
    assert.equal(menu.template, undefined)
    const editor = customEditors.find((entry) => entry.extensions.includes(extension))
    assert.equal(editor?.id, 'pr-launcher')
    assert.equal(editor.title, customEditors[0].title)
  }
})
