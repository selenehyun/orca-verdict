// Use the review worker's panel handlers with committed, invented files.
import { offSettings } from '../test-settings.mjs'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { symbolRequests } from '../../src/symbols.ts'

export function symbolWorker(base, head = base, log = () => {}, beta = false, betaEnabled = async () => beta, storage = offSettings) {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-symbols-'))
  const life = new AbortController()
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  const commit = (files, parent) => {
    for (const [path, text] of Object.entries(files)) {
      const file = join(dir, path)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, text)
    }
    git('add', '.')
    return git('-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit-tree', git('write-tree'), ...(parent ? ['-p', parent] : []), '-m', 'Seed')
  }
  git('init', '-q', '--template=')
  const lock = (version) => JSON.stringify({ packages: { 'node_modules/fixture-coupon': { version } } })
  if (beta) {
    base = { ...base, 'package-lock.json': lock('1.0.0') }
    head = { ...head, 'src/checkout.ts': head['src/checkout.ts'].replace("from './coupon'", "from 'fixture-coupon'"),
      'package-lock.json': lock('2.0.0') }
  }
  const before = commit(base)
  const after = commit(head, before)
  git('update-ref', 'HEAD', after)
  mkdirSync(join(dir, 'node_modules'))
  if (beta) {
    const pkg = join(dir, 'node_modules/fixture-coupon')
    mkdirSync(pkg)
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'fixture-coupon', version: '1.0.0', types: 'index.d.ts' }))
    writeFileSync(join(pkg, 'index.d.ts'), 'export declare class Coupon { apply(total: number): number }')
    writeFileSync(join(dir, 'package-lock.json'), lock('1.0.0'))
  }
  const handlers = new Map()
  const calls = new Map()
  const review = { version: 3, title: 'Sample', summary: '', status: 'open', files: [], findings: [], notes: [], repo: { base: before, head: after, mergeBase: before, headSha: after } }
  let enabled = false
  let settingReadFails = false
  const subscribers = new Set()
  const settings = {
    get: async (key) => {
      if (key !== 'symbolServerBeta') return betaEnabled()
      if (settingReadFails) throw new Error('setting unavailable')
      return enabled
    },
    set: async (key, value) => { enabled = value; for (const tell of subscribers) tell({ key }) },
    onDidChange: (tell) => { subscribers.add(tell); return { dispose: () => subscribers.delete(tell) } }
  }
  symbolRequests({ log, settings, storage, panels: {
    handle: (method, fn) => handlers.set(method, fn),
    post: (method, { id, ...batch }) => { if (method === 'symbols.live') calls.get(id)?.push(batch) }
  } }, { tabWs: async () => ({ path: dir }), tabText: async () => JSON.stringify(review) }, life.signal)
  return {
    before, after,
    failServerSetting: (fails) => { settingReadFails = fails },
    server: (action, agreement) => handlers.get('symbols.server')({ action, agreement }, { panel: { id: 'review' } }),
    async find(input, panel = 'review') {
      const rows = []
      calls.set(input.id, rows)
      try {
        const answer = await handlers.get('symbols.find')(input, { panel: { id: panel }, signal: life.signal })
        return { answer, rows }
      } finally { calls.delete(input.id) }
    },
    npmTypes: (id, panel = 'review') => handlers.get('symbols.npmTypes')({ id }, { panel: { id: panel }, signal: life.signal }),
    close: (panel = 'review') => handlers.get('symbols.close')({}, { panel: { id: panel } }),
    dispose: () => { life.abort(); rmSync(dir, { recursive: true, force: true }) }
  }
}
