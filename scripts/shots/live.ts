// Harness only: the worker's real gh.* requests (src/gh-worker.ts, through the person's gh) on a local port, so
// the shot page (?live=<port>) reads GitHub itself instead of the recording (writes are not served). Dev use on a sandbox PR only.
//   sh scripts/shots/live.sh build owner/repo#n out review file   # the PR's review as the remote open builds it
//   WS=<clone> sh scripts/shots/live.sh serve 7357              # gh.* for the page; WS: the checkout review's folder
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'
import type { OrcaWorkerApi } from 'orca/worker'
import { githubRequests } from '../../src/gh-worker'
import { GitHub, buildRemoteReview, ghExec } from '../../src/github'
import { serializeReview } from '../../src/format'
import { parsePrInput, partOf } from '../../src/gh-model'

const [cmd, arg, out] = process.argv.slice(2)
if (cmd === 'build') {
  const ref = parsePrInput(arg!)
  if (!ref?.owner) throw new Error('owner/repo#n')
  writeFileSync(out!, serializeReview(await buildRemoteReview(new GitHub(ghExec()), { owner: ref.owner, repo: ref.repo!, number: ref.number })))
  console.log('wrote', out)
} else {
  const handlers: Record<string, (input: unknown, ctx: unknown) => unknown> = {}
  const orca = { panels: { handle: (n: string, f: (i: unknown, c: unknown) => unknown) => void (handlers[n] = f), post: () => {} }, log: (m: string) => console.log(m), settings: { get: async () => undefined }, host: { call: async () => undefined } } as unknown as OrcaWorkerApi
  const ws = { id: 'ws', name: 'live', path: process.env.WS ?? process.cwd() }
  githubRequests(orca, { resolveWorkspace: async () => ws as never, tabWs: async () => ws as never, openInEditor: async () => {} })
  // A big gh.fresh answers in parts; the worker registers this in src/worker.ts, which is not mounted here.
  handlers['answer.part'] = (i) => partOf((i as { token: string }).token, (i as { offset: number }).offset)
  // Reads only (gh.mutate posts to the PR, gh.openPr and gh.openLocal write into the clone; gh.fresh fetches into it for a checkout review): unlisted names get "no handler".
  const reads = new Set(['gh.load', 'gh.reload', 'gh.page', 'gh.fresh', 'gh.avatar', 'gh.picture', 'answer.part'])
  createServer(async (req, res) => {
    // Only the shot page (served on 127.0.0.1): another page in the browser must not drive the person's gh.
    const origin = req.headers.origin ?? ''
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) return res.writeHead(403).end()
    res.setHeader('access-control-allow-origin', origin)
    if (req.method !== 'POST') return res.end()
    let body = ''
    for await (const c of req) body += c
    let name = req.url!
    try {
      name = decodeURIComponent(name.slice(1)) // a bad escape answers an error, not a crash
      const f = reads.has(name) ? handlers[name] : undefined
      if (!f) throw new Error(`no handler ${name}`)
      const input = JSON.parse(body || '{}')
      if (name === 'gh.fresh' && input.checkout) throw new Error('read-only: a checkout review is not refreshed here')
      res.end(JSON.stringify({ ok: await f(input, { panel: { id: 'p' } }) }))
    } catch (e) {
      console.log(name, 'failed:', (e as Error).message)
      res.end(JSON.stringify({ error: (e as Error).message }))
    }
  }).listen(Number(arg ?? 7357), '127.0.0.1', () => console.log('live gh on', arg ?? 7357))
}
