import { defineCheck } from 'orca/testing'
import type { PrListKey, PrRead, PrResult, PrSnapshot, PrTab } from 'orca'

const now = Date.now()
const review: PrSnapshot = {
  at: now - 120_000,
  warning: null,
  projects: [
    { name: 'web-app', key: 'example/web-app', count: 2, next: null, error: null, rows: [
      { number: 318, title: 'Retry only failed uploads after the connection drops', author: 'mina', created: now - 172_800_000, updated: now - 7_200_000, // i18n-exempt: seeded GitHub PR title
        review: 'required', checks: 'passed', comments: 3, labels: [{ name: 'bug', color: 'd73a49' }, { name: 'area: upload', color: '5319e7' }] }, // i18n-exempt: seeded GitHub PR title
      { number: 311, title: 'Move checkout totals to the server', author: 'joon', created: now - 432_000_000, updated: now - 86_400_000, // i18n-exempt: seeded GitHub PR title
        review: 'changes', checks: 'failed', comments: 12, labels: [{ name: 'enhancement', color: 'a2eeef' }] } // i18n-exempt: seeded GitHub PR title
    ] },
    { name: 'billing', key: 'example/billing', count: 1, next: null, error: null, rows: [
      { number: 84, title: 'Handle expired payment methods', author: 'ava', created: now - 10_800_000, updated: now - 3_600_000, review: 'approved', newCommits: true, checks: 'running' } // i18n-exempt: seeded GitHub PR title
    ] },
    { name: 'infrastructure-release-coordination-and-service-observability', key: 'example/infra', count: 1, next: null, error: null, rows: [
      { number: 202, title: 'Keep build artifacts for seven days when deployments are paused for a maintenance window', author: 'ren', created: now - 518_400_000, updated: now - 259_200_000, // i18n-exempt: seeded GitHub PR title
        review: 'draft', checks: 'passed', comments: 1, labels: [
          { name: 'infra', color: 'fbca04' }, { name: 'dependencies', color: '0969da' },
          { name: 'infrastructure-release-coordination-and-service-observability', color: '2da44e' }
        ] } // i18n-exempt: seeded GitHub PR title
    ] }
  ]
}
const needsReview: PrSnapshot = {
  ...review,
  projects: review.projects.map((project, i) => i ? project : { ...project, count: 3, rows: [
    { number: 325, title: 'Show upload progress in the task list', author: 'noah', created: now - 21_600_000, updated: now - 1_800_000, checks: 'passed' }, // i18n-exempt: seeded GitHub PR title
    ...project.rows
  ] })
}
const labelled = (page: PrSnapshot, numbers: number[]): PrSnapshot => ({ ...page, projects: page.projects.slice(0, 1).map(project => {
  const rows = numbers.map((number, i) => ({ number, title: `Rework payment step ${number}`, author: 'noah', created: now - 21_600_000, updated: now - 1_800_000, // i18n-exempt: seeded GitHub PR title
    labels: [i ? { name: 'DMG', color: 'd73a49' } : { name: 'WIP', color: 'fbca04' }] }))
  return { ...project, count: rows.length, rows }
}) })
export const seeded = {
  ok: true,
  value: {
    account: 'dev',
    list: { review, needsReview, reviewInProgress: labelled(review, [330, 331]), needsReviewInProgress: labelled(review, [330, 331, 332]), mine: { ...review, projects: [] }, all: review },
    current: 'example/web-app#318'
  }
} satisfies PrResult<PrRead>
export const listRequests = { 'prs.account': { ok: true as const, value: 'dev' }, 'prs.read': ({ tab }: { tab: PrListKey }) => ({ ...seeded, value: { ...seeded.value, list: { [tab]: seeded.value.list[tab] } } }), 'prs.current': seeded.value.current }

// A settled check can show the cold list by seeding a response with no completed tab.
const loading = (tab: PrTab) => ({
  requests: {
    ...listRequests,
    'prs.cache': ({ tab: key }: { tab?: PrListKey }) => key ? {} : { view: { tab, search: '', offsets: {}, groups: {} } },
    'prs.read': { ok: true as const, value: { account: 'dev', list: {}, current: null } }
  }
})
export default defineCheck({
  grouped: { requests: listRequests },
  needsReview: { requests: listRequests, storage: { 'prs.assignedOnly': false } },
  inProgress: { requests: listRequests, storage: { 'prs.inProgress': true } },
  hidden: { requests: listRequests, storage: { 'prs.hidden': [{ key: 'example/billing', name: 'billing' }] } },
  loadingReview: loading('review'),
  loadingMine: loading('mine'),
  loadingAll: loading('all'),
  empty: { requests: { ...listRequests, 'prs.read': { ok: true, value: { ...seeded.value, list: { review: { ...review, projects: [] } }, current: null } } } },
  signedOut: { requests: { ...listRequests, 'prs.account': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.read': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.current': null } }
})
