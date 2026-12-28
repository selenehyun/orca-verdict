import { assert, test } from 'orca/testing'
import { codexArgs } from './agents'

test('Codex without a work folder gets no shell or file tools, while checks retain read-only access', () => {
  const off = ['shell_tool', 'view_image', 'apply_patch_freeform', 'js_repl', 'code_mode'].map((name) => `features.${name}=false`)
  const explanation = codexArgs({ effort: 'low' }, '/schema.json', [])
  const check = codexArgs({ effort: 'low', cwd: process.cwd() }, '/schema.json', [])
  assert.ok(off.every((arg) => explanation.includes(arg)))
  assert.ok(off.every((arg) => !check.includes(arg)))
  assert.equal(check[check.indexOf('--sandbox') + 1], 'read-only')
})
