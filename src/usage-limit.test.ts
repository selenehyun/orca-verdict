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
