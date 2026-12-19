// Opt-in live checks against a real PR through the person's gh: VERDICT_LIVE_PR=owner/repo#n (reads only)
// and VERDICT_LIVE_WRITE=1 to also write (use a sandbox PR only). Skipped otherwise.
import { assert, test } from 'orca/testing'
import { GhError, GitHub, buildRemoteReview, ghExec, listThreads, listViewed, mutate, prMeta, readBefore, type Mutation } from './github'
import { parsePrUrl, type PrMeta } from './gh-model'
import { serializeReview } from './format'
import { writeFile } from 'node:fs/promises'

/** A write's context when the screen shows GitHub as it is. */
const seenNow = async (gh: GitHub, pr: PrMeta, m: Mutation) => ({ pr, before: await readBefore(gh, target!, m), expectedHead: pr.headSha, diff: { head: pr.headSha, baseSha: pr.baseSha }, pending: pr.pending ?? null })

const target = process.env.VERDICT_LIVE_PR ? parsePrUrl(process.env.VERDICT_LIVE_PR) : undefined
test('live read: meta, threads, viewed and the PR as a review', async () => {
  if (!target) return
  const gh = new GitHub(ghExec())
  const pr = await prMeta(gh, target!)
  const threads = await listThreads(gh, target!)
  const viewed = await listViewed(gh, target!)
  const review = await buildRemoteReview(gh, target!)
  console.log(JSON.stringify({ pr, threads: threads.length, viewed, files: review.files.map((f) => [f.path, f.status ?? 'modified', f.note ?? '', f.hunks?.length]) }, null, 1))
  assert.equal(pr.headSha, review.github!.headSha)
  if (process.env.VERDICT_LIVE_OUT) await writeFile(process.env.VERDICT_LIVE_OUT, serializeReview(review))
  // A recording of what the worker would answer, for replaying in the editor harness.
  if (process.env.VERDICT_LIVE_REC) await writeFile(process.env.VERDICT_LIVE_REC, JSON.stringify({ pr, threads, viewed }))
})

// Writes: only with VERDICT_LIVE_WRITE=1 and only on the sandbox repo.
const writable = target && process.env.VERDICT_LIVE_WRITE === '1' && target.owner === 'selenehyun' && target.repo === 'verdict-sandbox'
test('live write: pending review lifecycle, threads, replies, resolve, Viewed, submit, refusals', async () => {
  if (!writable) return
  const gh = new GitHub(ghExec())
  const log = (...a: unknown[]) => console.log('LIVE', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))))
  const ctx = async () => ({ pr: await prMeta(gh, target!) })
  const run = async (label: string, m: Mutation) => {
    try {
      const out = await mutate(gh, target!, await seenNow(gh, (await ctx()).pr, m), m)
      log(label, 'ok', out)
      return out
    } catch (e) {
      log(label, 'ERR', (e as GhError).code, (e as GhError).detail)
      return (e as GhError).code
    }
  }
  const stamp = new Date().toISOString().slice(11, 19)
  // 1. A pending review is created by the first comment, then resumed by the next ones.
  await run('line RIGHT cart.ts:4', { op: 'thread', path: 'src/cart.ts', body: `single line ${stamp}`, anchor: { line: 4, side: 'RIGHT' } })
  await run('range RIGHT cart.ts:9-10', { op: 'thread', path: 'src/cart.ts', body: `range ${stamp}`, anchor: { line: 10, side: 'RIGHT', startLine: 9, startSide: 'RIGHT' } })
  await run('line LEFT cart.ts:13', { op: 'thread', path: 'src/cart.ts', body: `old side ${stamp}`, anchor: { line: 13, side: 'LEFT' } })
  await run('file checkout.ts', { op: 'thread', path: 'src/checkout.ts', body: `file ${stamp}` })
  await run('line not in diff', { op: 'thread', path: 'src/cart.ts', body: 'nope', anchor: { line: 1, side: 'LEFT' } })
  let pr = (await ctx()).pr
  log('pending after 4', pr.pending)
  let threads = await listThreads(gh, target!)
  log('threads', threads.map((t) => [t.path, t.subjectType, t.line, t.startLine, t.diffSide, t.comments.map((c) => c.state)]))
  const mine = threads.flatMap((t) => t.comments).find((c) => c.body === `single line ${stamp}`)!
  await run('edit pending comment', { op: 'edit', commentId: mine.id, body: `single line ${stamp} (edited)`, was: mine })
  const file = threads.find((t) => t.subjectType === 'FILE')!.comments[0]
  await run('delete pending file comment', { op: 'delete', commentId: file.id, was: file })
  // 2. Discard, then build a second review and submit it as COMMENT.
  await run('discard', { op: 'discard' })
  log('pending after discard', (await ctx()).pr.pending ?? null, 'threads', (await listThreads(gh, target!)).length)
  await run('line again', { op: 'thread', path: 'src/cart.ts', body: `kept ${stamp}`, anchor: { line: 4, side: 'RIGHT' } })
  await run('range again', { op: 'thread', path: 'src/cart.ts', body: `kept range ${stamp}`, anchor: { line: 10, side: 'RIGHT', startLine: 9, startSide: 'RIGHT' } })
  await run('file again', { op: 'thread', path: 'src/checkout.ts', body: `kept file ${stamp}` })
  await run('reply into pending', { op: 'reply', threadId: (await listThreads(gh, target!))[0].id, body: `pending reply ${stamp}` })
  await run('submit COMMENT', { op: 'submit', event: 'COMMENT', body: `Verdict live test ${stamp}` })
  pr = (await ctx()).pr
  log('after submit', { pending: pr.pending ?? null, decision: pr.reviewDecision })
  threads = await listThreads(gh, target!)
  const t0 = threads.find((t) => t.comments.some((c) => c.body === `kept ${stamp}`))!
  await run('reply now', { op: 'reply', threadId: t0.id, body: `standalone reply ${stamp}` })
  await run('resolve', { op: 'resolve', threadId: t0.id })
  await run('unresolve', { op: 'unresolve', threadId: t0.id })
  await run('resolve again', { op: 'resolve', threadId: t0.id })
  // 3. Viewed: only these explicit calls set it.
  await run('viewed cart', { op: 'viewed', path: 'src/cart.ts', viewed: true })
  await run('viewed text', { op: 'viewed', path: 'src/text.ts', viewed: true })
  await run('unviewed text', { op: 'viewed', path: 'src/text.ts', viewed: false })
  log('viewed', await listViewed(gh, target!))
  // 4. GitHub forbids approving or requesting changes on your own PR: the error path.
  await run('APPROVE own PR', { op: 'submit', event: 'APPROVE', body: 'should be refused' })
  await run('REQUEST_CHANGES own PR', { op: 'submit', event: 'REQUEST_CHANGES', body: 'should be refused' })
  // 5. A stale snapshot is refused before anything is sent.
  try {
    const m: Mutation = { op: 'reply', threadId: t0.id, body: 'stale' }
    await mutate(gh, target!, { ...(await seenNow(gh, (await ctx()).pr, m)), expectedHead: '0'.repeat(40) }, m)
  } catch (e) {
    log('stale', (e as GhError).code)
  }
  log('final threads', (await listThreads(gh, target!)).map((t) => [t.path, t.line, t.isResolved, t.isOutdated, t.comments.length]))
})

// The drag-to-comment box's two posts, then cleanup: VERDICT_LIVE_WRITE=single, sandbox repo only.
test('live write: a single comment, a pending review comment, then both removed', async () => {
  if (!(target && process.env.VERDICT_LIVE_WRITE === 'single' && target.owner === 'selenehyun' && target.repo === 'verdict-sandbox')) return
  const gh = new GitHub(ghExec())
  const log = (...a: unknown[]) => console.log('LIVE', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))))
  const run = async (m: Mutation) => {
    const pr = await prMeta(gh, target)
    return mutate(gh, target, await seenNow(gh, pr, m), m)
  }
  const mineOf = async (body: string) => (await listThreads(gh, target)).flatMap((t) => t.comments.map((c) => ({ ...c, t }))).find((c) => c.body === body)
  assert.equal((await prMeta(gh, target)).pending ?? null, null, 'start with no pending review')
  const stamp = new Date().toISOString().slice(11, 19)
  const single = `drag single ${stamp}`
  log('single', await run({ op: 'single', path: 'src/cart.ts', body: single, anchor: { line: 10, side: 'RIGHT', startLine: 9, startSide: 'RIGHT' } }))
  const posted = (await mineOf(single))!
  log('posted', [posted.state, posted.t.line, posted.t.startLine, posted.t.diffSide])
  assert.equal(posted.state, 'SUBMITTED')
  assert.equal((await prMeta(gh, target)).pending ?? null, null, 'a single comment leaves no pending review')
  const pendingBody = `drag pending ${stamp}`
  log('pending', await run({ op: 'thread', path: 'src/cart.ts', body: pendingBody, anchor: { line: 13, side: 'LEFT', startLine: 12, startSide: 'LEFT' } }))
  const pending = (await mineOf(pendingBody))!
  log('pending comment', [pending.state, pending.t.line, pending.t.startLine, pending.t.diffSide])
  assert.equal(pending.state, 'PENDING')
  // With a pending review open, a single comment is refused (it must go into the review).
  const refused = await run({ op: 'single', path: 'src/cart.ts', body: 'nope', anchor: { line: 4, side: 'RIGHT' } }).then(() => 'sent', (e: GhError) => e.code)
  assert.equal(refused, 'changed')
  await run({ op: 'delete', commentId: posted.id, was: posted })
  await run({ op: 'discard' })
  assert.equal(await mineOf(single), undefined)
  assert.equal(await mineOf(pendingBody), undefined)
  assert.equal((await prMeta(gh, target)).pending ?? null, null)
  log('cleaned up')
})

test('live after push: outdated threads and DISMISSED viewed', async () => {
  if (!target || process.env.VERDICT_LIVE_AFTER_PUSH !== '1') return
  const gh = new GitHub(ghExec())
  console.log('LIVE after push', JSON.stringify({ head: (await prMeta(gh, target)).headSha, threads: (await listThreads(gh, target)).map((t) => [t.path, t.subjectType, t.line, t.originalLine, t.isOutdated, t.isResolved]), viewed: await listViewed(gh, target) }))
})
