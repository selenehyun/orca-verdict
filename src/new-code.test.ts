// Lines to check in new code: what is asked, what of an answer stays, and the worker's part with an invented AI. No CLI is started.
import { mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock } from 'node:test'
import { afterEach, assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import type { ReviewFile } from './format'
import { addedLine, marksOn, type NewCodeInput, newCodeInput } from './new-code'
import { findMarks } from './new-code-method'
import { newCodeRequests } from './new-code-requests'
import type { Source } from './symbols'

const home = await mkdtemp(join(tmpdir(), 'verdict-new-code-'))
process.env.HOME = process.env.USERPROFILE = home
const lives: AbortController[] = []
afterEach(() => {
  for (const life of lives.splice(0)) life.abort()
  return rm(join(home, '.verdict'), { recursive: true, force: true })
})

const code = ['export async function refund(id: string, amount?: number) {', '  const order = await orders.find(id)', '  return pay(order.charge, amount ?? order.total)', '}']
const files: ReviewFile[] = [{ path: 'src/refund.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1,4 @@', lines: code.map((text, i) => ({ type: 'add', text, newNo: i + 1 })) }] }] as ReviewFile[]
const mark = { path: 'src/refund.ts', line: 3, code: code[2]!, claim: 'A larger amount than the order is refunded.', evidence: 'amount ?? order.total', from: { path: 'src/refund.ts', line: 3 } }
/** An answer to both questions: this place is wrong, and stands. */
const place = { hunk: 'src/refund.ts#0', line: 3, basis: code[2], kind: 'defect', claim: mark.claim, source: 'src/refund.ts#0', evidence: '+  return pay(order.charge, amount ?? order.total)' }
const head = new Map([['src/refund.ts', code.join('\n')], ['src/pay.ts', 'export function pay(charge: string, amount: number) {\n  // No limit here.\n  return send(charge, amount)\n}']])

test('asks about a pull request that adds code in a measured language, with its tests, and not about one that is too large', () => {
  const input = newCodeInput([...files, { path: 'docs/a.md', hunks: [{ header: '', lines: [{ type: 'add', text: 'Refunds may not exceed the order.', newNo: 9 }] }] }] as ReviewFile[])
  if (!input || input === 'tooLarge') throw new Error('not asked')
  assert.deepEqual(input.hunks.map((h) => h.hunk), ['src/refund.ts#0'])
  assert.deepEqual(input.docs, [{ path: 'docs/a.md', lines: [[9, 'Refunds may not exceed the order.']] }])
  const other = (path: string, type = 'add', text = 'x = 1') => newCodeInput([{ path, hunks: [{ header: '', lines: [{ type, text, newNo: 1, oldNo: 1 }] }] }] as ReviewFile[])
  assert.equal(other('src/a.py'), undefined)
  assert.equal(other('src/a.test.ts'), undefined, 'only a test')
  assert.equal(other('src/a.ts', 'del'), undefined, 'only removed lines')
  assert.equal(other('src/a.ts', 'add', 'x'.repeat(80_000)), 'tooLarge')
})

test('a mark stays only on its added line, word for word', () => {
  const at = addedLine(files)
  assert.deepEqual(marksOn([mark], at), [mark])
  assert.deepEqual(marksOn([{ ...mark, line: 2 }, { ...mark, code: 'other' }, { ...mark, path: 'src/pay.ts' }, { ...mark, claim: '' }, { path: 'src/refund.ts' }, null], at), [])
  assert.deepEqual(marksOn({ marks: [mark] }, at), [])
  assert.deepEqual(marksOn([mark], (path, line) => (path === mark.path && line === 3 ? `${mark.code} // changed` : undefined)), [], 'the line changed since')
})

const ask = (input: Partial<Parameters<typeof findMarks>[0]>) => findMarks({ title: 'Refunds', hunks: (newCodeInput(files) as NewCodeInput).hunks, docs: [], rules: [], files: head, language: 'Korean', ask: async () => ({}), ...input })
test('two questions: the second refutes, with the files to read, and only what stands and is proven is a mark', async () => {
  const asked: { reads: boolean; turn: string; system: string }[] = []
  const answer = (stands: object[], found: object = { looked: [], places: [place] }) => ask({ ask: async (q) => (asked.push(q), q.reads ? { remarks: stands } : found) })
  const standing = { ...place, id: 'Q1', verdict: 'stands', why: '', weight: 1 }
  assert.deepEqual(await answer([standing]), [{ ...mark, evidence: code[2]!.trim() }])
  assert.deepEqual(asked.map((q) => q.reads), [false, true])
  assert.ok(asked[0]!.turn.includes('No limit here.'), 'the called function is shown')
  assert.ok(asked.every((q) => q.system.includes('Korean')))
  // The evidence can be in a file it read, at the place it names.
  assert.deepEqual((await answer([{ ...standing, source: 'src/pay.ts:2', evidence: '// No limit here.' }]))[0]?.from, { path: 'src/pay.ts', line: 2 })
  for (const [why, wrong] of Object.entries({
    refuted: { verdict: 'refuted' }, unproven: { verdict: 'unproven' }, 'evidence nowhere': { evidence: 'if (amount > order.total) throw' }, 'no evidence': { evidence: '' },
    'the line is not in the diff': { basis: 'return pay(order.charge)' }, 'another file': { hunk: 'src/pay.ts#0' }, 'a rule nobody wrote': { kind: 'broken_rule' }
  })) assert.deepEqual(await answer([{ ...standing, ...wrong }]), [], why)
  asked.length = 0
  assert.deepEqual(await answer([], { looked: [], places: [] }), [])
  assert.equal(asked.length, 1, 'nothing to refute')
  await assert.rejects(answer([], { text: 'no answer' }))
})

type Asked = { turn: string; reads: boolean; cwd?: string }
/** The worker's part with an invented AI and source. */
function worker({ on = true as unknown, stored = {} as Record<string, unknown>, answer = async (q: Asked): Promise<unknown> => q.reads ? { remarks: [{ ...place, verdict: 'stands', weight: 1 }] } : { looked: [], places: [place] }, source = async (): Promise<Source> => ({
  tree: async () => [...head.keys()], read: async (paths: string[]) => paths.map((p) => head.get(p))
} as unknown as Source) } = {}) {
  const asked: Asked[] = [], life = new AbortController()
  lives.push(life)
  let read = 0, changed = (_: { key: string }) => {}
  let handler!: (input: unknown, at: { panel: { id: string }; signal: AbortSignal }) => Promise<{ marks?: unknown[]; reason?: string }>
  const settings: Record<string, unknown> = { newCodeMarks: on }
  newCodeRequests({
    log() {}, settings: { get: async (key: string) => settings[key], onDidChange: (fn: typeof changed) => { changed = fn } },
    storage: { get: async (key: string) => stored[key] ?? null, set: async (key: string, value: unknown) => { stored[key] = value } },
    panels: { handle: (_: string, fn: typeof handler) => { handler = fn } }
  } as unknown as OrcaWorkerApi, { tabWs: async () => ({ path: '/repo' }), sourceOf: async () => (read++, source()), shares() {} }, life.signal,
  async () => async (q, cwd) => { const x = { turn: q.turn, reads: q.reads, cwd }; asked.push(x); return answer(x) })
  const input = { url: 'https://github.com/a/b/pull/1', head: 'a'.repeat(40), base: 'b'.repeat(40), title: 'Refunds', locale: 'ko', ...(newCodeInput(files) as object) }
  return {
    asked, stored, life, reads: () => read,
    off: () => { settings.newCodeMarks = false; changed({ key: 'newCodeMarks' }) },
    request: (more = {}, signal = new AbortController().signal) => handler({ ...input, ...more }, { panel: { id: 'p' }, signal })
  }
}
const copies = () => readdir(join(home, '.verdict/new-code')).catch(() => [])

test('off, or a setting that cannot be read as on: no question and no code is read', async () => {
  for (const on of [false, null, 'true']) {
    const w = worker({ on })
    assert.deepEqual(await w.request(), {})
    assert.deepEqual([w.asked.length, w.reads(), Object.keys(w.stored)], [0, 0, []])
  }
})

test('an answer is stored, and the same pull request asks nothing again', async () => {
  let seen: { text: string; mode: number } | undefined
  const w = worker({ answer: async (q) => {
    if (!q.reads) return { looked: [], places: [place] }
    seen = { text: await readFile(join(q.cwd!, 'src/pay.ts'), 'utf8'), mode: (await stat(q.cwd!)).mode & 0o777 }
    return { remarks: [{ ...place, verdict: 'stands', weight: 1 }] }
  } })
  const first = await w.request()
  assert.equal((first.marks?.[0] as typeof mark).claim, mark.claim)
  assert.equal(seen?.text, head.get('src/pay.ts'))
  if (process.platform !== 'win32') assert.equal(seen?.mode, 0o700)
  assert.deepEqual(await copies(), [], 'the copy is gone')
  assert.match(Object.keys(w.stored).join(), /^new-code-marks:v1:[0-9a-f]{64}$/)
  const again = worker({ stored: w.stored })
  assert.deepEqual(await again.request(), first)
  assert.deepEqual([again.asked.length, again.reads()], [0, 0])
  assert.equal((await worker({ stored: w.stored }).request({ head: 'c'.repeat(40) })).marks?.length, 1)
})

test('a failure is said and not stored, and leaves no copy', async () => {
  const w = worker({ answer: async (q) => { if (q.reads) throw new Error('boom'); return { looked: [], places: [place] } } })
  assert.match((await w.request()).reason!, /newCode\.failed.*newCode\.noAnswer/s)
  const lost = worker({ source: async () => { throw new Error('offline') } })
  assert.ok((await lost.request()).reason)
  assert.deepEqual([w.stored, lost.stored, await copies(), lost.asked.length], [{}, {}, [], 0])
})

test('turning it off ends the search: no second question, nothing stored, no copy', async () => {
  const w: ReturnType<typeof worker> = worker({ answer: async (q) => {
    if (!q.reads) w.off()
    return { looked: [], places: [place] }
  } })
  assert.deepEqual(await w.request(), {})
  await new Promise((done) => setTimeout(done, 50))
  assert.deepEqual([w.asked.length, w.stored, await copies()], [1, {}, []])
  // And in the middle of the second, which reads the copy.
  const late: ReturnType<typeof worker> = worker({ answer: async (q) => {
    if (!q.reads) return { looked: [], places: [place] }
    late.off()
    throw new Error('stopped')
  } })
  assert.deepEqual(await late.request(), {})
  for (let i = 0; i < 50 && (await copies()).length; i++) await new Promise((done) => setTimeout(done, 20))
  assert.deepEqual([late.stored, await copies()], [{}, []])
})

test('a start removes the old copies of a worker that ended, and nothing else', async () => {
  for (const name of ['copy-abc123', 'mine']) await mkdir(join(home, '.verdict/new-code', name), { recursive: true })
  worker().life.abort()
  await new Promise((done) => setTimeout(done, 100))
  assert.deepEqual((await copies()).sort(), ['copy-abc123', 'mine'], 'one this young can be in use')
  const now = Date.now() + 10 * 60_000
  const clock = mock.method(Date, 'now', () => now)
  worker().life.abort()
  for (let i = 0; i < 50 && (await copies()).length > 1; i++) await new Promise((done) => setTimeout(done, 20))
  clock.mock.restore()
  assert.deepEqual(await copies(), ['mine'])
})
