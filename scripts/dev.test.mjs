import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

test('the installed and dev PR menus open empty files in their own custom editor', () => {
  const installed = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  const out = execFileSync(process.execPath, ['scripts/dev.mjs'], { encoding: 'utf8' }).trim()
  const dev = JSON.parse(readFileSync(join(out, 'orca-plugin.json'), 'utf8'))
  for (const [manifest, extension, title] of [
    [installed, '.orcapr', 'Open GitHub pull request…'],
    [dev, '.devorcapr', 'Dev Open GitHub pull request…']
  ]) {
    const { newFiles, customEditors } = manifest.contributes
    const menu = newFiles?.find((entry) => entry.title === title)
    assert.equal(menu?.extension, extension)
    assert.equal(menu.template, undefined)
    assert.equal(menu.icon, manifest.icon)
    const editor = customEditors.find((entry) => entry.extensions.includes(extension))
    assert.equal(editor?.id, 'pr-launcher')
    assert.equal(editor.title, customEditors[0].title)
  }
})
