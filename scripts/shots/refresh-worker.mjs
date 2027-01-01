import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { REVIEW_EXT } from '../../src/build.mjs'
import { answer, hostAnswer, jsonBody, requestBody } from './wire.mjs'

// The commits are named the same in every play, as compare.mjs compares what is sent.
const DAY = '2026-12-19T09:00:00Z'

export function refreshWorker(activate, review, large) {
  const { github } = review
  const fixture = mkdtempSync(join(tmpdir(), 'verdict-refresh-'))
  process.on('exit', () => rmSync(fixture, { recursive: true, force: true }))
  const dir = join(fixture, 'checkout')
  mkdirSync(dir)
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: DAY, GIT_COMMITTER_DATE: DAY } }).trim()
  git('init', '-q', '-b', 'seed-refresh')
  git('remote', 'add', 'origin', `https://github.com/${github.owner}/${github.repo}.git`)
  git('config', 'branch.seed-refresh.remote', 'origin')
  git('config', 'branch.seed-refresh.merge', `refs/pull/${github.number}/head`)
  mkdirSync(join(dir, 'src'))
  const cartPath = 'src/cart.ts'
  const commit = (text) => {
    writeFileSync(join(dir, cartPath), text)
    git('add', cartPath)
    git('-c', 'user.name=Seed', '-c', 'user.email=seed@example.test', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Seed')
    return git('rev-parse', 'HEAD')
  }
  const lines = review.files.find((file) => file.path === cartPath).hunks[0].lines
  const tail = Array.from({ length: 10 }, (_, i) => '// stable line ' + (i + 1)).join('\n')
  const contents = (side) => [...lines.filter((line) => line[side] !== undefined).map((line) => line.text), tail, ''].join('\n')
  const baseText = contents('oldNo')
  const oldText = contents('newNo')
  const newText = oldText.replace('export type Item', '/* refreshed head */ export type Item')
  const base = commit(baseText)
  const old = commit(oldText)
  const head = commit(newText)
  const patch = git('diff', '--no-color', base, head, '--', cartPath).split('\n').slice(4).join('\n')
  const cart = { filename: cartPath, status: 'modified', patch }
  const files = large ? [cart, { filename: 'seed/large.txt', status: 'added', patch: '@@ -0,0 +1,2400 @@\n' + ('+' + 'large answer '.repeat(42) + '\n').repeat(2400) }] : [cart]
  const pull = { title: 'Seeded refresh', body: null, html_url: github.url, changed_files: files.length, head: { sha: head }, base: { sha: base, ref: 'main' } }
  writeFileSync(join(fixture, 'files.json'), JSON.stringify(files))
  writeFileSync(join(fixture, 'gh'), `#!${process.execPath}
const args = process.argv.slice(2)
const endpoint = args.find((arg) => arg.startsWith('repos/')) ?? ''
if (args[0] === 'pr' && args[1] === 'view') {
  console.log(JSON.stringify({ url: ${JSON.stringify(github.url)}, title: 'Seeded refresh', state: 'OPEN' }))
  process.exit(0)
}
if (args[0] === 'config') process.exit(1)
let body
if (args.includes('graphql')) {
  const viewer = { login: 'seed' }
  const page = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
  const pull = { id: 'seed', url: ${JSON.stringify(github.url)}, number: ${github.number},
    title: 'Seeded refresh', state: 'OPEN', isDraft: false, reviewDecision: null,
    baseRefOid: ${JSON.stringify(base)}, headRefOid: ${JSON.stringify(head)}, baseRefName: 'main',
    reviews: page, comments: page, files: page, reviewThreads: page }
  body = { data: { viewer, repository: { pullRequest: pull } } }
}
else if (endpoint.includes('/compare/')) body = { merge_base_commit: { sha: ${JSON.stringify(base)} } }
else if (endpoint.includes('/files?')) body = JSON.parse(require('node:fs').readFileSync(__dirname + '/files.json', 'utf8'))
else if (endpoint.includes('/contents/')) body = endpoint.endsWith(${JSON.stringify(head)}) ? ${JSON.stringify(newText)} : endpoint.endsWith(${JSON.stringify(old)}) ? ${JSON.stringify(oldText)} : ${JSON.stringify(baseText)}
else if (endpoint.endsWith('/pulls/${github.number}')) body = ${JSON.stringify(pull)}
else { console.error('Unexpected seeded gh command', process.argv.slice(2)); process.exit(2) }
console.log('HTTP/1.1 200 OK\\nContent-Type: application/json\\n\\n' + (typeof body === 'string' ? body : JSON.stringify(body)))
`, { mode: 0o700 })
  process.env.PATH = fixture + delimiter + process.env.PATH
  const handlers = new Map()
  const calls = []
  const waiting = new Map()
  const workspace = { id: 'seed-refresh', path: dir, name: 'Seeded refresh', kind: 'folder', hostId: 'local' }
  activate({
    panels: { handle: (name, fn) => handlers.set(name, fn), post: (name, value) => {
      answer(name, value)
      if (name === 'gh.choiceHeld') waiting.get(value.id)?.({ name, value })
    } },
    commands: { register() {} }, hooks: { on() {} }, events: { on() {} }, log() {},
    storage: { keys: async () => ['welcome.seen'], get: async () => true, set: async (_, value) => jsonBody(value), onDidChange: () => ({ dispose() {} }) },
    settings: { get: async () => undefined, onDidChange: () => ({ dispose() {} }) },
    host: { async call(name) {
      if (name === 'workspace.list') return { workspaces: [workspace] }
      if (name === 'workspace.readContext') return { workspaceId: workspace.id }
      throw new Error('Unexpected seeded host call ' + name)
    } }
  })
  const call = async (name, input, emit) => {
    requestBody(input)
    if (input.hold) waiting.set(input.hold.id, emit)
    try {
      const signal = AbortSignal.timeout(10_000)
      const value = hostAnswer(name, await handlers.get(name)(input, { panel: { id: 'seed-refresh', surface: 'editor' }, signal }))
      calls.push({ name, input, value })
      return value
    } finally {
      if (input.hold) waiting.delete(input.hold.id)
    }
  }
  const preflight = async () => {
    assert.equal(answer('probe', undefined), null)
    const foreign = runInNewContext('({ files: [] })')
    assert.equal(answer('probe', foreign), foreign)
    assert.throws(() => answer('probe', runInNewContext('new (class File {})()')), { code: 'action_failed' })
    assert.throws(() => answer('probe', 'x'.repeat(1_048_577)), { code: 'too_large' })
    assert.throws(() => answer('probe', Array.from({ length: 10_000 }, () => ({}))), { code: 'too_large' })
    for (const invalid of [{ missing: undefined }, [undefined], () => {}, NaN, new Date(), new Set()]) {
      assert.throws(() => answer('probe', invalid), { message: 'probe answered with a non-JSON value' })
    }
    const input = { github, verdictFrame: 'seed-refresh' }
    const results = await Promise.allSettled([
      call('gh.fresh', { ...input, keep: [] }).then((value) => assert.equal(value.review.github.headSha, head)),
      call('gh.lines', { ...input, asks: { cart: { from: { sha: old, path: 'src/cart.ts' }, to: { sha: head, path: 'src/cart.ts' } } } })
        .then((value) => assert.ok(value.maps.cart.hunks[0].lines.some((line) => line.type === 'add' && line.text.startsWith('/* refreshed head */'))))
    ])
    for (const result of results) if (result.status === 'rejected') console.error(result.reason.message)
    assert.ok(results.every((result) => result.status === 'fulfilled'), 'Seeded pinned worker answers')
    console.log('PASS seeded pinned gh.fresh and gh.lines answers')
  }
  const bind = async (frame, doc) => {
    const path = join(dir, 'refresh' + REVIEW_EXT)
    writeFileSync(path, JSON.stringify(doc))
    await call('review.bind', { verdictFrame: frame, title: doc.title, id: doc.id, findingIds: doc.findings.map(({ id }) => id), chosen: path, tags: ['seed'] })
  }
  return { base, old, head, bind, call, calls, preflight }
}
