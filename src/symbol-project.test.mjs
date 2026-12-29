import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import ts from '../vendor/typescript/typescript.cjs'
import { committedProject } from './symbol-project.mjs'

test('shared project selection reads inherited package settings from the review checkout', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'symbol-extends-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const checkout = join(root, 'checkout')
  const write = async (path, text) => {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text)
  }
  const files = {
    'app/tsconfig.json': '{"extends":"../base.json"}',
    'base.json': '{"extends":"@fixture/preset/react.json"}',
    'app/src/sample.js': 'export const value = 1',
    'app/src/excluded.js': '',
    'workspace/react.json': '{"compilerOptions":{"allowJs":true},"include":["${configDir}/src/*.js"]}',
  }
  const source = { disk: checkout, read: async (paths) => paths.map((path) => files[path]) }
  const pick = (name = 'sample.js') => committedProject(ts, source, new Set(Object.keys(files)), 'app/src/' + name)
  const preset = join(checkout, 'node_modules', '@fixture', 'preset')
  await write(join(preset, 'react.json'), '{"extends":["@fixture/base/react.json","./exclude.json"]}')
  await write(join(preset, 'node_modules', '@fixture', 'base', 'react.json'), '{"compilerOptions":{"allowJs":true},"include":["${configDir}/src/*.js"]}')
  await write(join(preset, 'exclude.json'), '{"exclude":["${configDir}/src/excluded.js"]}')

  assert.equal(await pick(), 'app/tsconfig.json')
  assert.equal(await pick('excluded.js'), null)
  await write(join(preset, 'exclude.json'), '{"files":["${configDir}/src/excluded.js"],"include":[]}')
  assert.equal(await pick('excluded.js'), 'app/tsconfig.json')
  assert.equal(await pick(), null)
  await write(join(preset, 'exclude.json'), ' '.repeat(256 * 1024 + 1))
  assert.equal(await pick(), null)
  await rm(join(preset, 'exclude.json'))
  assert.equal(await pick(), null)
  await write(join(preset, 'exclude.json'), '{"compilerOptions":{"allowJs":"invalid"}}')
  assert.equal(await pick(), null)

  await rm(preset, { recursive: true })
  const workspace = join(checkout, 'workspace')
  await write(join(workspace, 'react.json'), '{"compilerOptions":{"allowJs":false}}')
  await symlink(workspace, preset)
  assert.equal(await pick(), 'app/tsconfig.json')
  await rm(preset)
  const outside = join(root, 'outside')
  await write(join(outside, 'react.json'), files['workspace/react.json'])
  await symlink(outside, preset)
  assert.equal(await pick(), null)
})
