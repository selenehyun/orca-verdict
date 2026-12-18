// "Verdict: open latest review" picks up a self-review report (10_report.json) newer than every
// review: imported once per report and head, then opened.
import { mkdir, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { makeRepo } from './test-repo'
import { parseReview } from './format'
import * as main from './worker'

let worker: TestWorker | undefined
let cleanup: string | undefined
afterEach(async () => {
  await worker?.deactivate()
  if (cleanup) await rm(cleanup, { recursive: true, force: true })
})
const hostFor = (path: string) =>
  mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', displayName: 'feature', branch: 'feature', terminals: [] },
      'editor.open': { opened: true },
      'workspace.open': { opened: true },
      'statusBar.update': { ok: true }
    }
  })

test('open latest imports a newer self-review report once and opens it; the same report and head is reused', async () => {
  const { root, git } = await makeRepo()
  cleanup = root
  const reviews = join(root, '.orca', 'reviews')
  await mkdir(reviews, { recursive: true })
  await writeFile(join(reviews, 'older.orcareview'), '{}')
  const head = (await git('rev-parse', 'feature')).trim()
  const report = join(root, '_workspace', 'code-review', 'feature', '10_report.json')
  await mkdir(join(root, '_workspace', 'code-review', 'feature_prev'), { recursive: true })
  await mkdir(join(root, '_workspace', 'code-review', 'feature'), { recursive: true })
  const item = { n: 1, section: 'fix', severity: 'yellow', title: 'TWO가 대문자로 나갑니다', isVerified: true, agreement: { codex: false, claudeCode: false, isFocusArea: false }, locations: [{ path: 'src/a.ts', line: 2 }], what: '무슨 일', fix: { text: '소문자로', edits: [] }, ids: [] }
  await writeFile(report, JSON.stringify({ schema: 'self-review-report/1', target: 'feature', root, base: 'main', head, summary: 's', items: [item] }))
  const later = new Date(Date.now() + 5000)
  await utimes(report, later, later)
  const host = hostFor(root)
  worker = await mountWorker(main, { host })
  const rel = join('.orca', 'reviews', `self-review-feature-${head.slice(0, 12)}.orcareview`)
  assert.equal(await worker.command('review.openLatest'), `Imported and opened ${rel}`)
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-1', path: rel })
  const r = parseReview(await readFile(join(root, rel), 'utf8'))
  assert.ok(r.ok && r.review.findings[0].id === 'n1' && r.review.findings[0].suggestion === '소문자로')
  // The report is rewritten later (same head): the earlier import is opened, not duplicated.
  const again = new Date(Date.now() + 10_000)
  await utimes(report, again, again)
  assert.equal(await worker.command('review.openLatest'), `Opened ${rel}`)
  assert.deepEqual((await readdir(reviews)).filter((n) => n.endsWith('.orcareview')).sort(), ['older.orcareview', `self-review-feature-${head.slice(0, 12)}.orcareview`])
  assert.deepEqual(worker.refusals, [])
})
