import { defineCheck } from 'orca/testing'
import type { PrRead, PrResult, PrSnapshot, PrTab } from 'orca'

const now = Date.now()
const review: PrSnapshot = {
  at: now - 120_000,
  warning: null,
  projects: [
    { name: 'web-app', key: 'example/web-app', count: 2, next: null, error: null, rows: [
      { number: 318, title: 'Retry only failed uploads', author: 'mina', updated: now - 7_200_000, attention: [] }, // i18n-exempt: seeded GitHub PR title
      { number: 311, title: 'Move checkout totals to the server', author: 'joon', updated: now - 86_400_000, attention: ['failed'] } // i18n-exempt: seeded GitHub PR title
    ] },
    { name: 'billing', key: 'example/billing', count: 1, next: null, error: null, rows: [
      { number: 84, title: 'Handle expired payment methods', author: 'ava', updated: now - 3_600_000, attention: ['commits'] } // i18n-exempt: seeded GitHub PR title
    ] },
    { name: 'infrastructure-release-coordination-and-service-observability', key: 'example/infra', count: 1, next: null, error: null, rows: [
      { number: 202, title: 'Keep build artifacts for seven days when deployments are paused for a maintenance window', author: 'ren', updated: now - 259_200_000, attention: ['draft'] } // i18n-exempt: seeded GitHub PR title
    ] }
  ]
}
export const seeded = {
  ok: true,
  value: {
    account: 'dev',
    list: { review, mine: { ...review, projects: [] }, all: review },
    current: 'example/web-app#318'
  }
} satisfies PrResult<PrRead>
export const listRequests = { 'prs.account': { ok: true as const, value: 'dev' }, 'prs.read': ({ tab }: { tab: PrTab }) => ({ ...seeded, value: { ...seeded.value, list: { [tab]: seeded.value.list[tab] } } }), 'prs.current': seeded.value.current }

export default defineCheck({
  grouped: { requests: listRequests },
  empty: { requests: { ...listRequests, 'prs.read': { ok: true, value: { ...seeded.value, list: { review: { ...review, projects: [] } }, current: null } } } },
  signedOut: { requests: { ...listRequests, 'prs.account': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.read': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.current': null } }
})
