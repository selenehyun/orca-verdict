import { assert, test } from 'orca/testing'
import { paramsOf } from './i18n'
import { noteUsageLimit, usageLimit } from './usage-limit'

test('Claude usage limit gives the reset in the timezone printed by the CLI', () => {
  const now = Date.UTC(2026, 11, 28, 6)
  const reset = Date.UTC(2026, 11, 28, 6, 10)
  const message = "You've hit your 5-hour limit · resets 3:10pm (Asia/Seoul)"
  const reason = noteUsageLimit('claude', message, undefined, now)!
  assert.deepEqual(paramsOf(reason), { agent: 'Claude', at: reset })
  assert.equal(usageLimit('claude', reset - 1), reason)
  assert.equal(usageLimit('claude', reset), undefined)
})

test('only CLI quota errors count, including weekly and per-model quotas and structured rejection', () => {
  const now = Date.UTC(2026, 11, 29, 15, 30)
  for (const error of ['GitHub: API rate limit exceeded', 'API Error: Repeated 529 Overloaded errors', 'The context limit was exceeded']) {
    assert.equal(noteUsageLimit('claude', error, undefined, now), undefined)
    assert.equal(noteUsageLimit('codex', error, undefined, now), undefined)
  }
  assert.equal(noteUsageLimit('claude', '', { status: 'allowed_warning', rateLimitType: 'five_hour', resetsAt: now / 1000 + 100 }, now), undefined)
  assert.deepEqual(paramsOf(noteUsageLimit('claude', "You've hit your weekly limit · resets Mon 12:00am (Asia/Seoul)", undefined, now)!), {
    agent: 'Claude', at: Date.UTC(2027, 0, 3, 15)
  })
  assert.deepEqual(paramsOf(noteUsageLimit('claude', 'rate limit', { status: 'rejected', rateLimitType: 'seven_day_sonnet', resetsAt: now / 1000 + 55 }, now)!), {
    agent: 'Claude', at: now + 55_000
  })
  assert.ok(noteUsageLimit('claude', "You've hit your Opus limit", undefined, now + 60_000))
  assert.ok(noteUsageLimit('codex', 'Account allowance is exhausted', 'usageLimitExceeded', now))
  assert.ok(usageLimit('codex', now + 899_999))
  assert.equal(usageLimit('codex', now + 900_000), undefined)
  assert.ok(noteUsageLimit('codex', 'You’ve hit your usage limit for a model. Switch to another model now, or try again later.', undefined, now))
})

test('Claude recognizes time and date variants and never books a permitted overage', () => {
  const now = Date.UTC(2027, 3, 13, 6)
  const parse = (message: string, detail?: unknown) => paramsOf(noteUsageLimit('claude', message, detail, now)!)
  assert.equal(parse("You've hit your limit · resets 4pm (Asia/Seoul)").at, now + 3_600_000)
  assert.equal(parse("You've hit your usage limit · resets 3:10pm (Asia/Seoul)").at, now + 600_000)
  assert.equal(parse("You're out of usage credits · resets Apr 14 at 3:59pm (Asia/Seoul)").at, Date.UTC(2027, 3, 14, 6, 59))
  for (const rateLimitType of ['overage', 'seven_day_overage_included']) {
    const detail = { status: 'rejected', rateLimitType, resetsAt: now / 1000 + 55 }
    assert.equal(parse('Request rejected', detail).at, now + 55_000)
    for (const overage of [{ isUsingOverage: true }, { overageStatus: 'allowed' }, { overageStatus: 'allowed_warning' }])
      assert.equal(noteUsageLimit('claude', "You've hit your usage limit", { ...detail, ...overage }, now), undefined)
  }
})

test('a known future reset stays visible, with another attempt after at most 15 minutes', () => {
  const now = Date.UTC(2027, 3, 15, 6)
  const reason = noteUsageLimit('claude', "You've hit your weekly limit · resets Apr 20 at 4pm (Asia/Seoul)", undefined, now)
  assert.equal(paramsOf(reason!).at, Date.UTC(2027, 3, 20, 7))
  assert.equal(usageLimit('claude', now + 899_999), reason)
  assert.equal(usageLimit('claude', now + 900_000), undefined)
})

test('a time just past does not turn into a reset tomorrow, but a reset across midnight does', () => {
  const now = Date.UTC(2027, 3, 16, 6, 11)
  const reason = noteUsageLimit('claude', "You've hit your limit · resets 3:10pm (Asia/Seoul)", undefined, now)
  assert.deepEqual(paramsOf(reason!), { agent: 'Claude' })
  assert.equal(usageLimit('claude', now + 900_000), undefined)
  const midnight = noteUsageLimit('claude', "You've hit your limit · resets 12:15am (Asia/Seoul)", undefined, Date.UTC(2027, 3, 16, 14, 50))
  assert.equal(paramsOf(midnight!).at, Date.UTC(2027, 3, 16, 15, 15))
})

test('only a near reset can borrow the next year from the calendar', () => {
  const parse = (time: string, now: number) => paramsOf(noteUsageLimit('claude', `You've hit your weekly limit · resets ${time} (UTC)`, undefined, now)!)
  assert.deepEqual(parse('Jan 1 at 1am', Date.UTC(2026, 11, 31, 23)), { agent: 'Claude', at: Date.UTC(2027, 0, 1, 1) })
  assert.deepEqual(parse('Jan 1 at 12am', Date.UTC(2026, 11, 5)), { agent: 'Claude', at: Date.UTC(2027, 0, 1) })
  const now = Date.UTC(2027, 0, 2, 10)
  assert.deepEqual(parse('Jan 2 at 9am', now), { agent: 'Claude' })
  assert.deepEqual(parse('Dec 31 at 9am', now), { agent: 'Claude' })
  assert.deepEqual(parse('Feb 1 at 12am', now), { agent: 'Claude', at: Date.UTC(2027, 1, 1) })
})

test('Codex recognizes workspace credits and spending cap errors', () => {
  const now = Date.UTC(2027, 3, 17)
  for (const message of ['Your workspace is out of credits. Buy more to continue.', 'You hit your spend cap. Try again later.'])
    assert.deepEqual(paramsOf(noteUsageLimit('codex', message, undefined, now)!), { agent: 'Codex' })
})
