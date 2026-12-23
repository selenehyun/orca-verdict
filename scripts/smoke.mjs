// End-to-end smoke: talks to the bundled MCP server over stdio the way an agent does.
// node scripts/smoke.mjs   (makes and removes a temp git repo; exits non-zero on failure)
import { REVIEW_EXT as installedExt } from '../src/build.mjs'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const dev = process.argv.includes('--dev')
const plugin = new URL(dev ? '../.dev-plugin/' : '../', import.meta.url)
const { DATA_DIR, MCP_NAME, REVIEW_EXT } = await import(new URL('src/build.mjs', plugin))
const server = fileURLToPath(new URL('mcp/server.mjs', plugin))
const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-smoke-')))
const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: root, encoding: 'utf8' })
git('init', '-q', '-b', 'main')
mkdirSync(join(root, 'src'))
writeFileSync(join(root, 'src/a.ts'), 'one\ntwo\n')
git('add', '.')
git('commit', '-q', '-m', 'base')
git('checkout', '-q', '-b', 'feature')
writeFileSync(join(root, 'src/a.ts'), 'one\nTWO\nthree\n')
git('commit', '-q', '-am', 'change')

// cwd = the workspace, as Orca starts a plugin's stdio server for an agent.
const home = join(root, 'home')
mkdirSync(home)
const child = spawn('node', [server], { cwd: root, env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: ['pipe', 'pipe', 'inherit'] })
let buf = ''
const waiting = new Map()
child.stdout.setEncoding('utf8') // a character split across chunks stays whole
child.stdout.on('data', (chunk) => {
  buf += chunk
  for (let i; (i = buf.indexOf('\n')) >= 0; ) {
    const msg = JSON.parse(buf.slice(0, i))
    buf = buf.slice(i + 1)
    waiting.get(msg.id)?.(msg)
  }
})
// A server that dies fails the pending call at once, with how it ended.
const exited = new Promise((_, reject) => child.on('exit', (code, signal) => reject(new Error(`server exited (${signal ?? code})`))))
exited.catch(() => {})
let next = 1
const rpc = (method, params) =>
  Promise.race([exited, new Promise((resolve, reject) => {
    const id = next++
    // A hung server fails the smoke (and check.sh) instead of blocking it forever.
    const t = setTimeout(() => reject(new Error(`${method}: no answer in 30 s`)), 30_000).unref()
    waiting.set(id, (msg) => (clearTimeout(t), waiting.delete(id), resolve(msg)))
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })])
const tool = async (name, args) => {
  const res = (await rpc('tools/call', { name, arguments: args })).result
  if (res.isError) throw new Error(`${name}: ${res.content[0].text}`)
  assert.ok(!JSON.stringify(res).includes('\ufffd'), `${name}: a character was cut between two reads`)
  return res.structuredContent
}

try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: '0' } })
  assert.equal(init.result.serverInfo.name, MCP_NAME)
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const { tools } = (await rpc('tools/list', {})).result
  console.log('tools:', tools.map((t) => t.name).join(', '))

  // The bundle finds the skill file beside it, in the plugin and in the dev copy.
  assert.equal((await tool('review_guide', { topic: 'init-review-md' })).guide, readFileSync(new URL('../skills/init-review-md/SKILL.md', import.meta.url), 'utf8'))

  const created = await tool('review_create', {
    title: 'Smoke review',
    repo: { base: 'main', head: 'feature' },
    findings: [
      { id: 'caps', file: 'src/a.ts', line: 2, quote: 'TWO', severity: 'blocking', title: 'TWO shows in capitals on screen', summary: 'Caps', message: 'Why caps?', suggestion: '-TWO\n+two', basis: { kind: 'scenario', quote: 'render → TWO in caps' }, reach: 'reachable' },
      { id: 'three', file: 'src/a.ts', line: 3, quote: 'three', severity: 'nit', title: 'A new line nobody asked for ships', summary: 'three', message: 'New line?', suggestion: 'Drop it.', basis: { kind: 'scenario', quote: 'diff → extra line' }, reach: 'observed' }
    ]
  })
  assert.ok(created.path.endsWith(REVIEW_EXT))
  if (dev) {
    const installedPath = join(root, '.orca', 'reviews', created.id + installedExt)
    writeFileSync(installedPath, readFileSync(created.path))
    await assert.rejects(tool('review_get_decisions', { path: installedPath }), /expected an absolute .* path/)
  }
  console.log('created:', created.path)

  // Write a handed-over decision and a question into the file exactly as the editor's session would.
  const doc = JSON.parse(readFileSync(created.path, 'utf8'))
  doc.status = 'submitted'
  doc.createdBy = { agent: 'claude' }
  doc.findings[0].decision = { state: 'accepted', at: new Date().toISOString(), submitted: true }
  // Long enough to cross many pipe reads, some of them inside a character.
  const question = '이 줄은 왜 추가했나요? '.repeat(6000).trim()
  doc.findings[1].thread.push({ id: 'q1', from: 'human', text: question, at: new Date().toISOString() })
  writeFileSync(created.path, JSON.stringify(doc, null, 2) + '\n')

  const before = await tool('review_get_decisions', { path: created.path })
  assert.equal(before.findings[0].decision.state, 'accepted')
  assert.deepEqual(before.pendingQuestions, [{ findingId: 'three', question }])
  console.log('decisions:', before.progress, '| pending:', before.pendingQuestions.length)

  await tool('review_answer', { id: created.id, findingId: 'three', text: '목록 끝을 표시하려고요.' })
  assert.equal(JSON.parse(readFileSync(created.path, 'utf8')).findings[1].thread.at(-1).agentId, 'codex')
  await tool('review_reply', { id: 'inline-answer', text: 'A reply under the selected lines.' })
  assert.equal(JSON.parse(readFileSync(join(home, DATA_DIR, 'replies', 'inline-answer.json'), 'utf8')).agentId, 'codex')
  const after = await tool('review_get_decisions', { id: created.id })
  assert.deepEqual(after.pendingQuestions, [])
  assert.equal(after.findings[1].state, 'answered')

  const bad = (await rpc('tools/call', { name: 'review_get_decisions', arguments: { id: '../../etc/passwd' } })).result
  assert.equal(bad.isError, true)
  console.log('traversal refused:', bad.content[0].text)
  console.log('SMOKE OK')
} finally {
  child.kill()
  rmSync(root, { recursive: true, force: true })
}
