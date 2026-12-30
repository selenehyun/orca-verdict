import { assert, test } from 'orca/testing'
import { guideBlock, guideQueue } from './guide'

test('the first blocked condition wins', () => {
  let check = {
    saved: null as { mapSeen: boolean } | null, off: true, used: true, other: true,
    popup: true, writing: true, selecting: true, scrolling: true, inactive: true, outside: true
  }
  assert.equal(guideBlock(check), 'storage')
  check = { ...check, saved: { mapSeen: true } }
  assert.equal(guideBlock(check), 'off')
  check.off = false
  assert.equal(guideBlock(check), 'seen')
  check.saved = { mapSeen: false }
  const reasons = [
    ['used', 'used'], ['other', 'other'], ['popup', 'popup'], ['writing', 'writing'],
    ['selecting', 'selection'], ['scrolling', 'scroll'], ['inactive', 'inactive'], ['outside', 'target']
  ] as const
  for (const [field, reason] of reasons) {
    assert.equal(guideBlock(check), reason)
    check[field] = false
  }
  assert.equal(guideBlock(check), null)
})

function queue(entries: Record<string, unknown> = {}, options: { unreadable?: string; empty?: string; refuseWrite?: boolean; used?: boolean; day?: number } = {}) {
  const data = new Map(Object.entries(entries))
  const writes: string[] = []
  const work = guideQueue({
    async get(key) {
      if (key === options.unreadable) throw new Error('read failed')
      return key === options.empty ? null : data.get(key)
    },
    async set(key, value) {
      if (options.refuseWrite) throw new Error('write failed')
      writes.push(key)
      data.set(key, value)
    }
  }, Promise.resolve({ keys: [...data.keys()], seen: entries['welcome.seen'] === true, used: !!options.used }), () => new Date(2026, 11, options.day ?? 30))
  return { ...work, data, writes }
}

test('two claims serialize through the saved day and seen flag', async () => {
  const worker = queue()
  const both = await Promise.all([worker.claim(true), worker.claim(true)])
  assert.deepEqual(both.map(({ accepted }) => accepted), [true, false])
  assert.deepEqual(worker.data.get("guides"), { mapSeen: false, legacy: false, firstSeen: true, day: 20261230 })
  assert.deepEqual(worker.writes, ["guides", "guides"])
  assert.equal((await worker.claim()).accepted, false)
  const nextDay = queue({ guides: worker.data.get("guides") }, { day: 31 })
  assert.equal((await nextDay.claim()).accepted, true)
  assert.equal((await nextDay.claim(true)).accepted, false)
})

test('checking the old tour, map or prior use takes no storage slot', async () => {
  for (const legacy of [
    { 'cursor.tutorial': 'done' }, { 'cursor.tutorial': 'skipped' }, { 'cursor.tutorial': 'told' },
    { 'verdict.reviewOrder.guide': true }, { 'welcome.seen': true }
  ]) {
    const worker = queue(legacy)
    assert.deepEqual(await worker.state(), { mapSeen: true, legacy: true, firstSeen: true })
    assert.equal((await worker.claim(true)).accepted, false)
    assert.deepEqual(worker.writes, [])
  }
  assert.deepEqual(await queue({}, { used: true }).state(), { mapSeen: true, legacy: true, firstSeen: true })
  assert.deepEqual(await queue({ "cursor.tutorial": "skipped", guides: { mapSeen: false } }).state(), { mapSeen: true, legacy: true, firstSeen: true })
  const opened = queue()
  assert.equal((await opened.used()).accepted, true)
  assert.equal((await opened.claim(true)).accepted, true)
  assert.equal((await opened.claim()).accepted, false)
})

test('a failed read or write grants no card', async () => {
  for (const worker of [
    queue({}, { unreadable: 'cursor.tutorial' }),
    queue({ guides: { mapSeen: true } }, { empty: 'guides' }),
    queue({ guides: { mapSeen: false } }, { refuseWrite: true })
  ]) {
    assert.deepEqual(await worker.claim(true), { accepted: false, state: null })
    assert.deepEqual(worker.writes, [])
  }
})

test("a restart after opening Get Started still grants the first guide", async () => {
  const first = queue()
  await first.state()
  first.data.set("welcome.seen", true)
  const restarted = queue(Object.fromEntries(first.data))
  assert.equal((await restarted.claim(true)).accepted, true)
  assert.equal((await restarted.state())?.legacy, false)
})

test('feature uses and claims on different tabs preserve every ID in the same record', async () => {
  const one = queue({ guides: { mapSeen: true, firstSeen: true, legacy: false, seen: ['future'] } })
  const results = await Promise.all([
    one.claim(false, 'moved'), one.used(false, 'gap'), one.used(false, 'definition'), one.claim(false, 'pending')
  ])
  assert.deepEqual(results.map(({ accepted }) => accepted), [true, true, true, false])
  assert.deepEqual((await one.state())?.seen, ['future', 'moved', 'gap', 'definition'])
  const restarted = queue(Object.fromEntries(one.data), { day: 31 })
  for (const id of ['moved', 'gap', 'definition'] as const) assert.equal((await restarted.claim(false, id)).accepted, false)
  assert.equal((await restarted.claim(false, 'pending')).accepted, true)
})

test('old users miss only the pending comment card, and malformed seen lists are empty', async () => {
  const old = queue({ 'cursor.tutorial': 'done' })
  assert.equal((await old.claim(false, 'pending')).accepted, false)
  assert.equal((await old.claim(false, 'definition')).accepted, true)
  const malformed = queue({ guides: { mapSeen: true, firstSeen: true, legacy: false, seen: ['moved', 1] } })
  assert.equal((await malformed.claim(false, 'moved')).accepted, true)
  assert.deepEqual((await malformed.state())?.seen, ['moved'])
  const first = queue({ guides: { mapSeen: false, firstSeen: false, legacy: false } })
  assert.equal((await first.claim(false, 'gap')).accepted, false)
  assert.equal((await first.used(false, 'gap')).accepted, true)
  assert.equal((await first.claim(true)).accepted, true)
})
