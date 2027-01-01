import { defineCheck } from 'orca/testing'
import { searchOf } from '../src/pr-filters'
import { sortedListKey, type PrSort } from '../src/pr-sort'
import type { PrFilter, PrFilterSet, PrProject, PrRead, PrResult, PrSearchPage, PrSnapshot } from 'orca'

const noWip = '-label:"WIP","DMG"'
const unapproved = '-author:@me draft:false -review:approved'
const wider = `(review-requested:@me OR (${unapproved}))`
/** The sets of filters the samples have a list for, by the search that names it. */
export const keys = {
  review: `review-requested:@me ${noWip}`, reviewAll: 'review-requested:@me',
  needsReview: `${wider} ${noWip}`, needsReviewAll: wider,
  unapproved: `${unapproved} ${noWip}`, unapprovedAll: unapproved,
  mine: `author:@me ${noWip}`, mineAll: 'author:@me', all: noWip, everything: ''
}
export type Seeded = keyof typeof keys
/** The sample a set of filters asks for, else its search. */
export const asked = (filters: PrFilterSet) => (Object.entries(keys).find(([, key]) => key === searchOf(filters))?.[0] ?? searchOf(filters)) as Seeded
/** The saved filters with these on. The third one is at hand here, unlike at the start. */
export const filtersOn = (...on: string[]): PrFilter[] => [
  { id: 'requested', group: 'show', on: on.includes('requested'), kept: true, terms: [{ field: 'review-requested', values: ['@me'] }] },
  { id: 'mine', group: 'show', on: on.includes('mine'), kept: true, terms: [{ field: 'author', values: ['@me'] }] },
  { id: 'unapproved', group: 'show', on: on.includes('unapproved'), kept: true, terms: [{ field: 'author', not: true, values: ['@me'] }, { field: 'draft', values: ['false'] }, { field: 'review', not: true, values: ['approved'] }] },
  { id: 'wip', group: 'narrow', on: on.includes('wip'), kept: true, terms: [{ field: 'label', not: true, values: ['WIP', 'DMG'] }] }
]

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
const only = (page: PrSnapshot, ...numbers: number[]): PrSnapshot => ({ ...page, projects: page.projects.map(project => {
  const rows = project.rows.filter(row => numbers.includes(row.number))
  return { ...project, count: rows.length, rows }
}).filter(project => project.count) })
/** The sample lists by their short names. */
export const samples: Record<Seeded, PrSnapshot> = {
  review, needsReview, reviewAll: withLabelled(review, { 330: 5_400_000, 331: 36_000_000 }), needsReviewAll: withLabelled(needsReview, { 330: 5_400_000, 331: 36_000_000, 332: 900_000 }),
  unapproved: only(needsReview, 325), unapprovedAll: only(withLabelled(needsReview, { 332: 900_000 }), 325, 332),
  mine: { ...review, projects: [] }, mineAll: { ...review, projects: [] }, all: review, everything: review
}
export const answer = (list: Partial<Record<Seeded, PrSnapshot>>, account = 'dev', current: string | null = 'example/web-app#318') =>
  ({ ok: true as const, value: { account, current, list: Object.fromEntries(Object.entries(list).map(([name, page]) => [keys[name as Seeded] ?? name, page])) } }) satisfies PrResult<PrRead>
export const seeded = answer(samples)
const count = (page?: PrSnapshot) => page?.projects.reduce((n, project) => n + project.count, 0) ?? 0
export const listRequests = {
  'prs.account': { ok: true as const, value: 'dev' },
  'prs.read': ({ filters }: { filters: PrFilterSet }) => answer({ [asked(filters)]: samples[asked(filters)] ?? review }),
  'prs.counts': ({ lists }: { lists: PrFilterSet[] }) => ({ ok: true as const, value: lists.map(filters => count(samples[asked(filters)] ?? review)) }),
  'prs.current': seeded.value.current
}

// A settled check can show the cold list by seeding a response with no completed list.
const loading = (...on: string[]) => ({
  requests: { ...listRequests, 'prs.cache': {}, 'prs.read': answer({}) },
  storage: { 'prs.filters': filtersOn(...on, 'wip') }
})
const saved = (...on: string[]) => ({ requests: listRequests, storage: { 'prs.filters': filtersOn(...on) } })
const shop = { key: 'example/shop-web', project: 'shop-web' }
const merged = { ...shop, number: 1284, title: 'Round totals per line', author: 'minji', state: 'merged' as const, ended: now - 21 * 86_400_000 } // i18n-exempt: seeded GitHub title
const closed = { ...shop, number: 1266, title: 'Try a new invoice layout', author: 'june', state: 'closed' as const, ended: now - 30 * 86_400_000 } // i18n-exempt: seeded GitHub title
const invoice = { ...shop, number: 1391, title: 'Send the invoice mail again on failure', author: 'dana', created: now - 7_200_000 } // i18n-exempt: seeded GitHub title
const invoiceDate = { ...invoice, number: 1377, title: 'Show the invoice date in local time', author: 'june', created: now - 86_400_000 } // i18n-exempt: seeded GitHub title
const invoiceMerged = { ...merged, number: 1302, title: 'Format the invoice mails', author: 'dana', ended: now - 7 * 86_400_000 } // i18n-exempt: seeded GitHub title
const section = { rows: [], count: 0, next: null }
export function searchSample(query: string): PrResult<PrSearchPage> {
  return { ok: true, value: {
    exact: query === '#1284' ? [merged] : [],
    open: query === 'invoice' ? { ...section, rows: [invoice, invoiceDate], count: 2 } : section,
    closed: query === 'invoice' ? { rows: [invoiceMerged, closed], count: 14, next: 'fixture-more' } : section,
    failed: [], limited: false
  } }
}
const searchFilters = (...on: string[]) => filtersOn(...on).map(filter => filter.id === 'unapproved' ? { ...filter, kept: false } : filter)
const pickSearch = (search: string) => ({
  requests: { ...listRequests, 'prs.search': searchSample(search), 'prs.counts': { ok: true as const, value: [3, 5, 0] } },
  storage: { 'prs.filters': searchFilters('requested') },
  persisted: { plugin: { 'prs.lastView': { search } } }
})
const recentMerged: PrFilter = {
  id: 'own-merged', name: '최근 머지', group: 'show', on: true, kept: true, // i18n-exempt: seeded filter
  terms: [{ field: 'state', values: ['merged'] }, { field: 'merged', values: ['newer 14 days'] }]
}
const mergedPage = { ...review, projects: [{
  key: shop.key, name: shop.project, count: 8, error: null, next: null,
  rows: [invoiceMerged, { ...merged, number: 1298, title: 'Keep the cart after sign-in', ended: now - 8 * 86_400_000 }, // i18n-exempt: seeded GitHub title
    { ...merged, number: 1291, title: 'Drop the old price field', ended: now - 13 * 86_400_000 }] // i18n-exempt: seeded GitHub title
}] }
const sortStudy = (name: string) => ({
  ...saved('mine', 'wip'),
  requests: {
    ...listRequests,
    'prs.counts': { ok: true as const, value: [10, 4, 7] },
    'prs.read': ({ filters, sort = 'updated-desc' }: { filters: PrFilterSet; sort?: PrSort }) => ({
      ok: true as const,
      value: { ...seeded.value, list: { [sortedListKey(searchOf(filters), sort)]: review } }
    })
  },
  storage: {
    'prs.filters': filtersOn('mine', 'wip').map(filter => ({ ...filter, kept: true })),
    'prs.sort': {
      selected: 'order-study',
      made: [{ id: 'order-study', name, sort: 'updated-desc' }]
    }
  }
})

export const introPr = { key: 'acme/shop', title: 'Free shipping for VIP orders', number: 128 } // i18n-exempt: seeded GitHub PR title
const introRows = [
  { ...introPr, author: 'maya', review: 'required', checks: 'passed' },
  { title: 'Keep the cart after sign-in', number: 127, author: 'leo', checks: 'passed' }, // i18n-exempt: seeded GitHub PR title
  { title: 'Send a receipt after checkout', number: 124, author: 'jo', checks: 'running' } // i18n-exempt: seeded GitHub PR title
] satisfies PrProject['rows']
const introPage: PrSnapshot = {
  at: now, warning: null, projects: [{ key: introPr.key, name: 'shop', count: introRows.length, next: null, error: null, rows: introRows }]
}
export const introSidebar = (current: string | null = null) => ({
  storage: { 'prs.filters': filtersOn('requested', 'wip') },
  requests: {
    'prs.cache': {},
    'prs.order': { focused: introPr.key, recent: [] },
    'prs.current': current,
    'prs.account': { ok: true as const, value: 'you' },
    'prs.read': ({ filters, sort = 'updated-desc' }: { filters: PrFilterSet; sort?: PrSort }) => ({
      ok: true as const, value: { account: 'you', current, list: { [sortedListKey(searchOf(filters), sort)]: introPage } }
    }),
    'prs.counts': ({ lists }: { lists: PrFilterSet[] }) => ({ ok: true as const, value: lists.map(filters => asked(filters) === 'mine' ? 0 : introRows.length) })
  }
})

export default defineCheck({
  introFilm: introSidebar(),
  introFilmSelected: introSidebar(`${introPr.key}#${introPr.number}`),
  sortToday: sortStudy('최근에 바뀐 PR'), // i18n-exempt: seeded sort order
  sortClosed: sortStudy('최근에 바뀐 PR'), // i18n-exempt: seeded sort order
  sortLongName: sortStudy('이번 주에 다시 살펴볼 결제 수단과 주문 확인 및 배송 안내 변경 순서'), // i18n-exempt: seeded sort order
  sortFrench: sortStudy('Demandes à relire cette semaine'), // i18n-exempt: seeded sort order
  searchNumber: pickSearch('#1284'),
  searchText: pickSearch('invoice'),
  searchEmpty: pickSearch('zebra cutoff'),
  filterMerged: {
    requests: { ...listRequests, 'prs.counts': { ok: true, value: [3, 5, 0, 8] }, 'prs.read': { ok: true, value: { account: 'dev', current: null, list: {
      [searchOf({ show: [recentMerged.terms], narrow: [] })]: mergedPage
    } } } },
    storage: { 'prs.filters': [...searchFilters().filter(filter => filter.id !== 'wip'), recentMerged] }
  },
  grouped: { requests: listRequests },
  savedOrders: {
    ...saved('requested', 'wip'),
    storage: { ...saved('requested', 'wip').storage, 'prs.sort': {
      selected: 'order-waiting', made: [
        { id: 'order-waiting', name: '오래 기다린 PR', sort: 'updated-asc' }, // i18n-exempt: seeded sort order
        { id: 'order-opened', name: '먼저 열린 PR', sort: 'created-asc' } // i18n-exempt: seeded sort order
      ]
    } },
    requests: { ...listRequests, 'prs.read': ({ sort = 'updated-desc' }: { sort?: PrSort }) => {
      const page = { ...review, projects: review.projects.map(project => ({ ...project, rows: [...project.rows].reverse() })) }
      return { ok: true, value: { ...seeded.value, list: { [sortedListKey(keys.review, sort)]: page } } }
    } }
  },
  needsReview: saved('requested', 'unapproved', 'wip'),
  withInProgress: saved('requested'),
  movedLabels: { requests: listRequests, settings: { inProgressLabels: 'WIP, DMG, On hold, Blocked, Later' } },
  ownWords: { requests: listRequests, storage: { 'prs.filters': filtersOn('requested', 'wip').map(filter => filter.id === 'wip' ? { ...filter, name: 'Ready only', description: 'Leaves out what is not ready' } : filter) } }, // i18n-exempt: seeded filter
  asked: { requests: listRequests, storage: { 'prs.filters': [...filtersOn('requested', 'wip'), { id: 'own-1', group: 'narrow', on: true, kept: true, name: 'Waiting for more than two days', description: 'Only PRs opened more than two days ago', terms: [{ field: 'created', values: ['older 2 days'] }] }] } }, // i18n-exempt: seeded filter
  longName: { requests: listRequests, storage: { 'prs.filters': [...filtersOn('requested', 'wip'), { id: 'own-1', group: 'narrow', on: true, kept: true, name: '아주 긴 이름의 필터가 좁은 사이드바에서 어떻게 보이는지 확인하는 예시다', description: 'Only PRs opened more than two days ago', terms: [{ field: 'created', values: ['older 2 days'] }] }] } }, // i18n-exempt: seeded filter
  hidden: { requests: listRequests, storage: { 'prs.hidden': [{ key: 'example/billing', name: 'billing' }] } },
  loadingReview: loading('requested'),
  loadingMine: loading('mine'),
  loadingAll: loading(),
  empty: { requests: { ...listRequests, 'prs.read': answer({ review: { ...review, projects: [] } }) } },
  signedOut: { requests: { ...listRequests, 'prs.account': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.read': { ok: false, error: '\u2063i18n:gh.err.auth' }, 'prs.current': null } }
})
