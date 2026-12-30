import { assert, test } from 'orca/testing'
import { guideBlock, guideQueue } from './guide'

test('the first blocked condition wins', () => {
  let check = {
    saved: null as { mapSeen: boolean } | null, off: true, used: true, tutorial: true, other: true,
    popup: true, writing: true, selecting: true, scrolling: true, inactive: true, outside: true
  }
  assert.equal(guideBlock(check), 'storage')
  check = { ...check, saved: { mapSeen: true } }
  assert.equal(guideBlock(check), 'off')
  check.off = false
  assert.equal(guideBlock(check), 'seen')
  check.saved = { mapSeen: false }
  const reasons = [
    ['used', 'used'], ['tutorial', 'tutorial'], ['other', 'other'], ['popup', 'popup'], ['writing', 'writing'],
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
  const both = await Promise.all([worker.claim(), worker.claim()])
  assert.deepEqual(both.map(({ accepted }) => accepted), [true, false])
  assert.deepEqual(worker.data.get('guides'), { mapSeen: true, day: 20261230 })
  assert.deepEqual(worker.writes, ['guides', 'guides'])
  assert.equal((await queue({ guides: { mapSeen: false, day: 20261230 } }).claim()).accepted, false)
  assert.equal((await queue({ guides: { mapSeen: false, day: 20261230 } }, { day: 31 }).claim()).accepted, true)
})

test('checking the old tour, map or prior use takes no storage slot', async () => {
  for (const legacy of [
    { 'cursor.tutorial': 'done' }, { 'cursor.tutorial': 'skipped' }, { 'cursor.tutorial': 'told' },
    { 'verdict.reviewOrder.guide': true }, { 'welcome.seen': true }
  ]) {
    const worker = queue(legacy)
    assert.deepEqual(await worker.state(), { mapSeen: true })
    assert.equal((await worker.claim()).accepted, false)
    assert.deepEqual(worker.writes, [])
  }
  assert.deepEqual(await queue({}, { used: true }).state(), { mapSeen: true })
  assert.deepEqual(await queue({ 'cursor.tutorial': 'skipped', guides: { mapSeen: false } }).state(), { mapSeen: false })
  const opened = queue()
  assert.equal((await opened.used()).accepted, true)
  assert.deepEqual(await opened.state(), { mapSeen: true })
  assert.equal((await opened.claim()).accepted, false)
})

test('a restart after opening Get Started still grants the first map card', async () => {
  const first = queue()
  await first.state()
  first.data.set('welcome.seen', true)
  const restarted = queue(Object.fromEntries(first.data))
  assert.equal((await restarted.claim()).accepted, true)
})

test('a failed read or write grants no card', async () => {
  for (const worker of [
    queue({}, { unreadable: 'cursor.tutorial' }),
    queue({ guides: { mapSeen: true } }, { empty: 'guides' }),
    queue({ guides: { mapSeen: false } }, { refuseWrite: true })
  ]) {
    assert.deepEqual(await worker.claim(), { accepted: false, state: null })
    assert.deepEqual(worker.writes, [])
  }
})
