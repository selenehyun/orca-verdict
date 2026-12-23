import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import * as installed from '../src/build.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const temp = process.argv.includes('--temp')
const out = temp ? mkdtempSync(join(tmpdir(), 'verdict-dev-')) : join(root, '.dev-plugin')
const constants = 'src/build.mjs'
const manifest = 'orca-plugin.json'
const dev = {
  REVIEW_EXT: '.devorcareview',
  PR_FORM_EXT: '.devorcapr',
  MCP_NAME: 'verdict-dev',
  DATA_DIR: '.verdict-dev',
  MCP_POINTER_PATH: '',
  LEDGER_PREFIX: '.dev-',
  AUTO_OPEN_PR: false,
  STATUS_PREFIX: 'Dev '
}

function devManifest() {
  const json = JSON.parse(readFileSync(join(root, manifest), 'utf8'))
  const { customEditors, newFiles, mcpServers, commands, keybindings, statusBarItems, settings } = json.contributes
  const launcher = customEditors.find(({ id }) => id === 'pr-launcher')
  const menu = newFiles.find(({ id }) => id === 'open-pr')
  const autoOpen = settings.find(({ key }) => key === 'autoOpenPr')
  assert.deepEqual(customEditors[0].extensions, [installed.REVIEW_EXT])
  assert.deepEqual(launcher.extensions, [installed.PR_FORM_EXT])
  assert.equal(menu.extension, installed.PR_FORM_EXT)
  assert.equal(mcpServers[0].name, installed.MCP_NAME)
  assert.deepEqual(mcpServers[0].env, {
    VERDICT_MCP_NAME: installed.MCP_NAME, VERDICT_MCP_POINTER: installed.MCP_POINTER_PATH
  })
  assert.equal(autoOpen.default, installed.AUTO_OPEN_PR)
  json.id = dev.MCP_NAME
  json.name = 'Verdict Dev'
  customEditors[0].title = json.name
  customEditors[0].extensions = [dev.REVIEW_EXT]
  launcher.title = json.name
  launcher.extensions = [dev.PR_FORM_EXT]
  menu.title = dev.STATUS_PREFIX + menu.title
  menu.extension = dev.PR_FORM_EXT
  mcpServers[0].name = dev.MCP_NAME
  delete mcpServers[0].env
  mcpServers[0].args = [join(out, 'mcp/server.mjs')]
  commands.forEach((command) => { command.title = dev.STATUS_PREFIX + command.title })
  keybindings[0].key = 'Mod+Alt+Shift+G'
  statusBarItems[0].text = dev.STATUS_PREFIX + statusBarItems[0].text
  statusBarItems[0].tooltip = dev.STATUS_PREFIX + statusBarItems[0].tooltip
  autoOpen.default = dev.AUTO_OPEN_PR
  const trace = settings.find(({ key }) => key === 'directorTrace')
  trace.description = trace.description.replace(installed.DATA_DIR, dev.DATA_DIR)
  return JSON.stringify(json, null, 2) + '\n'
}

function write(target, content) {
  const file = join(out, target)
  if (lstatSync(file, { throwIfNoEntry: false })?.isFile() && readFileSync(file).equals(Buffer.from(content))) return
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.' + process.pid + '.tmp'
  writeFileSync(tmp, content, { flag: 'wx' })
  renameSync(tmp, file)
}

function build() {
  const files = execFileSync('git', [
    'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
    'assets', 'editor', 'examples', 'mcp', 'scripts', 'skills', 'src', 'vendor', 'LICENSE', 'tsconfig.json'
  ], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  const keep = new Set([manifest, constants])
  for (const source of new Set(files)) {
    if (source === constants) continue
    const from = join(root, source)
    const stat = lstatSync(from, { throwIfNoEntry: false })
    if (!stat) continue
    if (!stat.isFile()) throw new Error('Expected a regular plugin file: ' + source)
    const target = source.endsWith(installed.REVIEW_EXT) ? source.slice(0, -installed.REVIEW_EXT.length) + dev.REVIEW_EXT : source
    keep.add(target)
    write(target, readFileSync(from))
  }
  write(constants, Object.entries(dev).map(([name, value]) => 'export const ' + name + ' = ' + JSON.stringify(value)).join('\n') + '\n')
  write(manifest, devManifest())
  for (const file of readdirSync(out, { recursive: true })) {
    if (!keep.has(file) && !file.startsWith('.orca') && !lstatSync(join(out, file)).isDirectory()) rmSync(join(out, file))
  }
}

try {
  mkdirSync(out, { recursive: true })
  if (!lstatSync(out).isDirectory()) throw new Error('The development output must be a real folder')
  build()
} catch (error) {
  if (temp) rmSync(out, { recursive: true, force: true })
  throw error
}
console.log(out)
if (process.argv.includes('--watch')) {
  // Poll git's file set too, so checkout, add, remove and editor atomic saves are all picked up.
  for (;;) {
    await setTimeout(1000)
    try { build() } catch (error) { console.error(error.message) }
  }
}
