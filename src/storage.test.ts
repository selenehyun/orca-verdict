// Records of old reviews make room for new ones, through the worker and a store with Orca's own limits and messages.
import { REVIEW_EXT } from './build.mjs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { parseReview, serializeReview, textTag, type Review } from './format'
import { draftSlot } from '../editor/sync'
import { onFull } from '../editor/pending'
import { reviewRecords, setWithRoom } from './storage'
import { makeRepo, tagsOf, until } from './test-repo'
import * as main from './worker'

const HOUR = 3600_000
const workers: TestWorker[] = []
let root = ''
afterEach(async () => {
  for (const w of workers.splice(0)) await w.deactivate()
  if (root) await rm(root, { recursive: true, force: true, maxRetries: 5 })
  root = ''
})

type Store = Map<string, any>
const bytes = (text: string) => new TextEncoder().encode(text).length
/** Orca's plugin store: its limits, its sizes (JSON with an indent of 2) and its messages. */
function put(store: Store, key: string, value: unknown) {
  if (!store.has(key) && store.size >= 1024) throw new Error('storage exceeds the 1024-key limit')
  if (bytes(JSON.stringify(Object.fromEntries([...store, [key, value]]), null, 2)) > 5242880) throw new Error('storage exceeds 5242880 bytes')
  store.set(key, value)
}
/** The seven records an older Verdict kept of each review, oldest first. */
const old = (n: number, view: unknown = { opened: [] }): [string, unknown][] => Array.from({ length: n }, (_, i): [string, unknown][] => [
  [`view:old-${i}`, view], [`cost:old-${i}`, { v: 1, by: {} }], [`seen:old-${i}@/gone`, { findings: {}, hunks: [] }], [`cursor-start:finding:cost:old-${i}`, 'shown'],
  [`card-height:["old-${i}",null,"b",null,null,null]:"f1"`, 80], [`pr-start:https://github.com/o/r/pull/${i}@abc`, 'shown'], [`review-order-v1:${i}`, '{"result":{},"ms":1}']
]).flat()
/** What the store still has of review `i`. */
const left = (store: Store, i: number) => [...store.keys()].filter((k) => k.includes(`old-${i}@`) || k.endsWith(`old-${i}`) || k.includes(`"old-${i}"`))
const settings: [string, unknown][] = [['welcome.seen', true], ['diffMode', 'split'], ['cursor.tutorial', 'done'], ['openPrMode', 'local'], ['prs.hidden', []], ['prs.recent', { account: 'a', projects: [] }]]

const sample = async () => {
  const r = parseReview(await readFile(fileURLToPath(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url)), 'utf8'))
  if (!r.ok) throw new Error(r.errors[0])
  return r.review
}
/** A review file of a round nobody owes anything. */
async function file(id: string, change: Partial<Review> = {}) {
  const r = await sample()
  const path = join(root, '.orca', 'reviews', `${id}${REVIEW_EXT}`)
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  await writeFile(path, serializeReview({ ...r, findings: r.findings.map((f) => ({ ...f, thread: [], explain: undefined })), ...change, id }))
  return path
}
async function mount(store: Store, refuseGuide = false) {
  root ||= (await makeRepo()).root
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws', branch: 'feature', displayName: 'feature', terminals: [] },
      'statusBar.update': { ok: true }, 'agents.list': { agents: [] },
      'storage.get': ({ key }: { key: string }) => ({ value: store.get(key) ?? null }),
      'storage.set': ({ key, value }: { key: string; value: unknown }) => {
        if (refuseGuide && key === 'guides') throw new Error('storage unavailable')
        put(store, key, value)
        return { ok: true }
      },
      'storage.delete': ({ key }: { key: string }) => (store.delete(key), { ok: true }),
      'storage.keys': () => ({ keys: [...store.keys()] })
    }
  })
  const worker = await mountWorker(main, { host })
  workers.push(worker)
  return worker
}
async function open(worker: TestWorker, path: string) {
  const r = parseReview(await readFile(path, 'utf8'))
  if (!r.ok) throw new Error(r.errors[0])
  await worker.request('review.bind', { title: r.review.title, findingIds: r.review.findings.map((f) => f.id), id: r.review.id, tags: await tagsOf(path) }, { panel: 'review-tour' })
}
const swept = (worker: TestWorker) => until(() => worker.logs.some((l) => /^storage: \d+ old records removed/.test(l)), 'a sweep')

test('the worker opens a review when the first guide record cannot be saved', async () => {
  const store: Store = new Map()
  const worker = await mount(store, true)
  assert.deepEqual(await worker.request('guide.state', {}), { state: null })
  await open(worker, await file('new'))
  await until(() => store.has('used:new'), 'its use noted')
  assert.equal(store.has('guides'), false)
})

test('at 1,024 keys a new review is saved, and the oldest reviews went whole', async () => {
  const store: Store = new Map([...settings, ...old(145)])
  for (let i = 0; store.size < 1024; i++) store.set(`cost:last-${i}`, {})
  assert.throws(() => put(store, 'view:new', {}), /1024-key/)
  const before = new Map(store)
  const worker = await mount(store)
  await open(worker, await file('new'))
  await swept(worker)
  await until(() => store.has('used:new'), 'its use noted')
  for (const key of ['view:new', 'cost:new', 'seen:new']) put(store, key, {})
  assert.ok(store.size <= 520, `${store.size} keys`)
  assert.deepEqual([left(store, 0), left(store, 60), left(store, 144).length], [[], [], 5])
  assert.deepEqual(Array.from({ length: 145 }, (_, i) => left(store, i).length).filter((n) => n && n !== 5), [])
  for (const [key] of settings) assert.ok(store.has(key), key)
  // An older Verdict reads these: each is as it wrote it, and the new ones have names it does not know.
  for (const [key, value] of store) if (before.has(key) && key !== 'tabs.bound') assert.deepEqual(value, before.get(key))
  assert.deepEqual([...store.keys()].filter((k) => !before.has(k)).sort(), ['cost:new', 'seen:new', 'tabs.bound', 'used:new', 'view:new'])
})

test('at 5 MiB a refused write makes room and goes through', async () => {
  const store: Store = new Map(settings)
  const worker = await mount(store)
  const view = { opened: ['x'.repeat(80_000)] }
  for (const [key, value] of old(65, view)) store.set(key, value)
  const big = { opened: ['y'.repeat(60_000)] }
  assert.ok(store.size < 768)
  assert.throws(() => put(store, 'view:new', big), /5242880 bytes/)
  // As the editor writes (editor/pending.ts store).
  const store_ = setWithRoom(async (key, value) => put(store, key, value), () => worker.request('storage.free', {}, { panel: 'review-tour' }), () => assert.fail('still full'))
  await store_('view:new', big)
  assert.deepEqual(store.get('view:new'), big)
  assert.ok(bytes(JSON.stringify(Object.fromEntries(store), null, 2)) < 2_800_000)
  assert.deepEqual(left(store, 0), [])
})

test('what is open, unsent, asked, running or sent stays, whatever its age', async () => {
  root = (await makeRepo()).root
  const now = Date.now()
  const asked = (await sample()).findings.map((f) => ({ ...f, explain: undefined, thread: [{ id: 'q', from: 'human' as const, text: 'Why?', at: '2026-12-18T10:00:00Z' }] }))
  const files = { tab: await file('old-0'), drive: await file('old-1'), sent: await file('old-2'), asked: await file('old-3', { findings: asked }), idle: await file('old-6') }
  const box = `box:${JSON.stringify([JSON.stringify([root, '/gone/x']), 'old-4'])}`
  const kept: [string, unknown][] = [
    ['tabs.bound', { p: { file: files.tab, real: files.tab } }],
    ['skills.drives', { [`${files.drive}\nrun`]: {} }],
    [`sent:${JSON.stringify([root, files.sent])}@abc`, []],
    ['used:old-3', { at: now - 90 * 24 * HOUR, files: [files.asked], also: [] }],
    [`draft:${textTag(box)}:${now}:id`, { scope: box, value: { draft: 'Unsent' }, savedAt: now }],
    [`change-desk:${JSON.stringify(['/gone/y', 'old-5', 'o', 'r', 1, 'me'])}`, { at: now, questions: [] }],
    [`change-send:${JSON.stringify(['/gone/z', 'q1'])}`, { state: 'sent', since: now - 29 * 24 * HOUR }],
    ['used:old-7', { at: now - 2 * HOUR, files: [], also: [] }],
    ['asks:cost:old-8', { at: now - 2 * 24 * HOUR, questions: [] }]
  ]
  const store: Store = new Map([...settings, ...kept, ['used:old-6', { at: 1, files: [files.idle], also: [] }], ...old(10)])
  for (let i = 0; store.size < 1000; i++) store.set(`sent:other@${i}`, []) // unsent texts alone fill it, so all that may go does
  await swept(await mount(store))
  for (const [key, value] of kept) assert.deepEqual(store.get(key), value, key)
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => left(store, i).filter((k) => !/^(used|sent|change|asks)/.test(k)).length), [5, 5, 5, 5, 5, 5, 0, 5, 5, 0])
  assert.equal([...store.keys()].filter((key) => key.startsWith('sent:other@')).length, 1000 - settings.length - kept.length - 1 - 70)
})

test('the least recently used go first, with the shared records no other review names', async () => {
  const store: Store = new Map(settings)
  const now = Date.now()
  for (let i = 0; i < 130; i++) {
    // The first made is the last used.
    store.set(`used:r${i}`, { at: now - (i + 30) * 24 * HOUR, files: [], also: [`review-order-v1:${i}`, 'skills:/ws/all', ...(i > 127 ? ['skills:/ws/old'] : []), `card-height:[null,"T${i}"]:`] })
    for (const key of [`view:r${i}`, `cost:r${i}`, `review-order-v1:${i}`, `card-height:[null,"T${i}"]:["a.ts"]`]) store.set(key, 1)
    if (i > 100) for (let n = 0; n < 6; n++) store.set(`seen:r${i}@/ws${n}`, 1)
  }
  store.set('skills:/ws/all', {}).set('skills:/ws/old', {})
  await swept(await mount(store))
  assert.deepEqual([store.has('view:r0'), store.has('review-order-v1:0'), store.has('card-height:[null,"T0"]:["a.ts"]'), store.has('skills:/ws/all')], [true, true, true, true])
  assert.deepEqual([...store.keys()].filter((k) => /r129|:129|T129|ws\/old/.test(k)), [])
})

test('two workers sweep one store at once and take no more than one would', async () => {
  root = (await makeRepo()).root
  const store: Store = new Map([...settings, ...old(140)])
  const path = await file('new')
  const both = await Promise.all([mount(store), mount(store)])
  await Promise.all(both.map((w) => open(w, path)))
  await Promise.all(both.map(swept))
  await until(() => store.has('used:new'), 'its use noted')
  assert.ok(store.size > 490 && store.size <= 520, `${store.size} keys`)
  assert.deepEqual(Array.from({ length: 140 }, (_, i) => left(store, i).length).filter((n) => n && n !== 5), [])
})

test('records that name no review go after every review that may go, and not once a tab names them', async () => {
  root = (await makeRepo()).root
  const path = await file('open')
  const store: Store = new Map([...settings, ['tabs.bound', { p: { file: path, real: path } }], ['view:open', 1], ['review-order-v1:open', 'paid'], ['changed-behavior:open', 'paid']])
  // Old reviews enough to get to half: nothing unnamed goes, though all of it is older.
  for (let i = 0; store.size < 800; i++) store.set(`view:old-${i}`, 1)
  await swept(await mount(store))
  assert.deepEqual([store.size, store.get('review-order-v1:open'), store.get('changed-behavior:open')], [512, 'paid', 'paid'])
  // Not enough: they go too, the first made first, but for the one a tab names while the sweep runs.
  store.clear()
  for (const [key, value] of [...settings, ['view:old-0', 1]] as [string, unknown][]) store.set(key, value)
  for (let i = 0; store.size < 800; i++) store.set(`review-order-v1:${i}`, 'paid')
  const drop = store.delete.bind(store)
  store.delete = (key) => {
    if (key === 'review-order-v1:4') store.set('used:late', { at: Date.now(), files: [], also: ['review-order-v1:5'] })
    return drop(key)
  }
  await swept(await mount(store))
  assert.deepEqual(['view:old-0', 'review-order-v1:0', 'review-order-v1:4', 'review-order-v1:5', 'review-order-v1:6', 'review-order-v1:700'].filter((key) => store.has(key)), ['review-order-v1:5', 'review-order-v1:700'])
  assert.equal(store.size, 513) // half, and the record the tab made meanwhile
})

test('an old review opened while the sweep of a new one runs keeps its records, and the paid order it names', async () => {
  const store: Store = new Map(Array.from({ length: 10 }, (_, i) => [`view:old-${i}`, 1]))
  for (const key of ['view:back', 'cost:back', 'seen:back@/w']) store.set(key, 1)
  for (let i = 0; store.size < 768; i++) store.set(`review-order-v1:${i}`, 'paid')
  const r = await sample()
  let reopened: Promise<unknown> | undefined
  const records = reviewRecords({
    get: async (key: string) => store.get(key) ?? null, keys: async () => [...store.keys()], set: async (key: string, value: unknown) => put(store, key, value),
    delete: async (key: string) => {
      if (!reopened) {
        reopened = records.opened({ ...r, id: 'back' }, '/w/back', [])
        records.shares('cost:back', 'review-order-v1:200')
        await new Promise((done) => setTimeout(done, 50)) // time for both to be noted
      }
      store.delete(key)
    }
  } as Parameters<typeof reviewRecords>[0], { log: () => {}, say: () => assert.fail('full'), tabs: async () => [], read: async () => '' })
  await records.opened({ ...r, id: 'new' }, '/w/new', [])
  await records.free(false) // the end of the sweep
  await reopened
  assert.deepEqual(['view:old-9', 'view:back', 'cost:back', 'seen:back@/w', 'review-order-v1:199', 'review-order-v1:200'].filter((key) => store.has(key)), ['view:back', 'cost:back', 'seen:back@/w', 'review-order-v1:200'])
})

test('a refused write never lands over a newer one made while room was made', async () => {
  const store: Store = new Map(Array.from({ length: 1024 }, (_, i) => [`view:${i}`, 1]))
  let newer: Promise<void> | undefined
  const set = setWithRoom(async (key, value) => put(store, key, value), async () => {
    store.delete('view:0')
    await (newer ??= set('focusMode', false))
  }, () => assert.fail('still full'))
  await set('focusMode', true)
  assert.equal(store.get('focusMode'), false)
})

test('with nothing to remove, a refused write is told once', async () => {
  const store: Store = new Map(settings)
  const now = Date.now()
  for (let i = 0; store.size < 1024; i++) store.set(`used:r${i}`, { at: now, files: [], also: [] })
  const worker = await mount(store)
  await open(worker, await file('new'))
  await until(() => worker.logs.filter((l) => /not saved: .*1024-key|not noted: .*1024-key/.test(l)).length > 1, 'both writes refused')
  assert.equal(worker.posts.filter((p) => p.event === 'storage.full').length, 1)
  assert.equal(store.size, 1024)
  let told = 0, freed = 0
  await assert.rejects(setWithRoom(async () => { throw new Error('storage exceeds the 1024-key limit') }, async () => void freed++, () => void told++)('k', 1), /1024-key/)
  await assert.rejects(setWithRoom(async () => { throw new Error('value exceeds 262144 bytes') }, async () => void freed++, () => void told++)('k', 1), /262144/)
  assert.deepEqual([told, freed], [1, 1])
})

test('the editor asks for room before a draft is lost, and says it when there is none', async () => {
  const store: Store = new Map(Array.from({ length: 1024 }, (_, i) => [`view:${i}`, 1]))
  const real = Object.getOwnPropertyDescriptor(globalThis, 'orca')
  let room = true, told = 0
  const asked: string[] = []
  Object.defineProperty(globalThis, 'orca', { configurable: true, value: {
    storage: { set: async (key: string, value: unknown) => put(store, key, value), delete: async (key: string) => void store.delete(key) },
    // On a busy machine: room is there after 40 s, and Orca gives up on a request after 30 s unless told otherwise.
    plugin: { request: async (name: string, _: unknown, options?: { timeoutMs?: number }) => {
      asked.push(name)
      if ((options?.timeoutMs ?? 30_000) < 40_000) throw new Error('timeout')
      if (room) store.delete('view:0')
      return { ok: true }
    } }
  } })
  onFull(() => told++)
  try {
    const failed: string[] = []
    const save = (text: string) => {
      const slot = draftSlot('box:x', (e) => failed.push((e as Error).message))
      slot.change(text)
      return slot.flush()
    }
    assert.equal(await save('kept'), true)
    assert.deepEqual([[...store.values()].at(-1).value, asked, told, failed], ['kept', ['storage.free'], 0, []])
    room = false
    assert.equal(await save('refused'), false)
    assert.deepEqual([asked.length, told, failed], [2, 1, ['storage exceeds the 1024-key limit']])
  } finally {
    onFull(() => {})
    if (real) Object.defineProperty(globalThis, 'orca', real)
    else delete (globalThis as { orca?: unknown }).orca
  }
})
