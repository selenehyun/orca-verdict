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
/** The same list with the labelled PRs of its first project too, latest update first as GitHub answers. */
const withLabelled = (page: PrSnapshot, ages: Record<number, number>): PrSnapshot => ({ ...page, projects: page.projects.map((project, i) => {
  if (i) return project
  const rows = [...project.rows, ...Object.entries(ages).map(([number, age], j) => ({ number: Number(number), title: `Rework payment step ${number}`, author: 'noah', created: now - 172_800_000, updated: now - age, // i18n-exempt: seeded GitHub PR title
    labels: [j ? { name: 'DMG', color: 'd73a49' } : { name: 'WIP', color: 'fbca04' }] }))].sort((a, b) => b.updated! - a.updated!)
  return { ...project, count: rows.length, rows }
}) })
export const seeded = {
  ok: true,
  value: {
    account: 'dev',
    list: { review, needsReview, reviewAll: withLabelled(review, { 330: 5_400_000, 331: 36_000_000 }), needsReviewAll: withLabelled(needsReview, { 330: 5_400_000, 331: 36_000_000, 332: 900_000 }), mine: { ...review, projects: [] }, all: review },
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
  withInProgress: { requests: listRequests, storage: { 'prs.hideInProgress': false } },
  manyLabels: { requests: listRequests, settings: { inProgressLabels: 'WIP, DMG, On hold, Blocked, Later' } },
  hidden: { requests: listRequests, storage: { 'prs.hidden': [{ key: 'example/billing', name: 'billing' }] } },
  loadingReview: loading('review'),
  loadingMine: loading('mine'),
  loadingAll: loading('all'),
  empty: { requests: { ...listRequests, 'prs.read': { ok: true, value: { ...seeded.value, list: { review: { ...review, projects: [] } }, current: null } } } },
  signedOut: { requests: { ...listRequests, 'prs.account': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.read': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.current': null } }
})
