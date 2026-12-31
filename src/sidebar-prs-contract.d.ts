import 'orca'
import type { PrFacts, PrSuggestion } from './pr-suggestions'
import type { MadeOrder, OrderChange, PrSort } from './pr-sort'

declare module 'orca' {
  /** One qualifier of a GitHub search, checked in src/pr-filters.ts. Several values: any of them. `@me` is the person. */
  export type PrTerm = {
    field: 'review-requested' | 'author' | 'reviewed-by' | 'commenter' | 'mentions' | 'assignee' | 'draft' | 'review' | 'status' | 'label' | 'title' | 'base' | 'comments' | 'created' | 'updated' | 'state' | 'merged' | 'closed'
    not?: true
    values: string[]
  }
  /** `kept`: at hand, as a button above the list. All `terms` must hold. `name` and `description`: the person's own words, else those of the built-in filter. */
  export type PrFilter = { id: string; group: 'show' | 'narrow'; on: boolean; kept: boolean; terms: PrTerm[]; name?: string; description?: string }
  /** One step of a change asked for in words, made in order by `applied`. `filter`: a new one, or a built-in one as it was at first. `before`: the filter it comes before, `end` for the last place. */
  export type PrFilterChange = { id: string; gone?: true; filter?: PrFilter; change?: Partial<Omit<PrFilter, 'id'>>; before?: string }
  /** The filters of a list: PRs of any in `show` (every open PR without one) that pass all in `narrow`. */
  export type PrFilterSet = { show: PrTerm[][]; narrow: PrTerm[][] }
  /** A list's name: its filter search and sort order. */
  export type PrListKey = string
  export type SidebarPr = {
    number: number
    title: string
    author: string
    created?: number
    updated?: number
    state?: 'merged' | 'closed'
    ended?: number
    review?: 'required' | 'changes' | 'approved' | 'draft'
    newCommits?: true
    checks?: 'passed' | 'failed' | 'running'
    comments?: number
    labels?: { name: string; color: string }[]
    moreLabels?: number
  }
  export type PrProject = { key: string; name: string; count: number; rows: SidebarPr[]; next: string | null; error: string | null; /** Named, but not read yet. */ loading?: true }
  /** A repository the person hid from the sidebar: owner/repo, and the name it was listed by. */
  export type HiddenRepo = { key: string; name: string }
  /** `at` is 0 until every project of a first read is in. */
  export type PrSnapshot = { at: number; projects: PrProject[]; warning: string | null; more?: boolean; stale?: true }
  export type PrView = { search: string; offsets: Record<string, number>; groups: Record<PrListKey, number> }
  export type PrList = Record<PrListKey, PrSnapshot | undefined>
  export type PrRead = { account: string; list: PrList; current: string | null }
  /** Repositories (owner/repo) in the order their groups go first: the focused workspace's, then those of PRs opened lately. */
  export type PrOrder = { focused: string | null; recent: string[] }
  /** Projects of the running `prs.read` that asked with this number, as they arrive. `start`: every project of the list, in its order. */
  export type PrPart = { read: number; projects: PrProject[]; start?: { more: boolean } }
  export type PrResult<T> = { ok: true; value: T } | { ok: false; error: string }

  export type PrSearchHit = SidebarPr & { key: string; project: string }
  export type PrSearchSection = { rows: PrSearchHit[]; count: number; next: string | null }
  export type PrSearchPage = {
    open: PrSearchSection
    closed: PrSearchSection
    exact: PrSearchHit[]
    projectKeys?: string[]
    failed: HiddenRepo[]
    limited: boolean
    truncated?: true
    restarted?: true
    missing?: { section: 'open' | 'closed'; projects: HiddenRepo[] }[]
  }

  interface PluginPanelEvents {
    'prs.active': string | null
    'prs.opened': null
    /** Time to show this step of the example that `prs.hintStep` is typing. */
    'prs.hintStep': { id: number; step: number }
    'prs.part': PrPart
    'prs.searchScope': { read: number; keys: string[] }
    /** A review was sent in this repository, or its PR `merged` was merged. */
    'prs.reviewed': { account: string; key: string; merged?: number }
  }
  interface PluginRequests {
    'prs.cache': {
      /** `slot`: one of the kept lists, from 0. */
      input: { slot?: number; view?: PrView; clear?: true; hidden?: HiddenRepo[] }
      output: { view?: PrView; account?: string; key?: PrListKey; page?: PrSnapshot; offset?: number }
    }
    'prs.account': { input: {}; output: PrResult<string> }
    /** `hidden` projects are not read. `missing`: the kept list is fresh, so read only the projects it lacks. */
    'prs.read': { input: { filters: PrFilterSet; sort?: PrSort; account?: string; offset?: number; read?: number; hidden?: HiddenRepo[]; missing?: boolean }; output: PrResult<PrRead> }
    /** How many PRs each of these lists has, in every repository that is not hidden. */
    'prs.counts': { input: { account: string; lists: PrFilterSet[]; hidden?: HiddenRepo[] }; output: PrResult<number[]> }
    /** The person's words for what to add, change or delete, turned into changes by their agent. The filters carry the names on screen. */
    'prs.ask': { input: { text: string; filters: PrFilter[]; orders?: MadeOrder[]; selectedOrder?: string }; output: PrResult<{ changes: PrFilterChange[]; order?: OrderChange } | { refusal: string }> }
    /** Posts each step after its wait, but answers for the last: true. No `waits` stops it. False: stopped, another window types now, or `id` is not above the panel's last one. */
    'prs.hintStep': { input: { id: number; waits: number[] }; output: boolean }
    'prs.hintRejected': { input: Partial<Record<'label' | 'width' | 'duplicate' | 'limit' | 'order' | 'unchanged', number>>; output: null }
    'prs.suggest': {
      input: { filters: PrFilter[]; orders: MadeOrder[]; selectedOrder: string; locale: string;
        facts: PrFacts }
      output: PrSuggestion[] | null
    }
    'prs.search': {
      input: { account: string; query: string; read?: number; hidden?: HiddenRepo[]; page?: { section: 'open' | 'closed'; after: string } }
      output: PrResult<PrSearchPage>
    }
    'prs.more': { input: { account: string; filters: PrFilterSet; sort?: PrSort; key: string; after: string }; output: PrResult<PrProject> }
    'prs.open': { input: { account: string; key: string; number: number; address?: true }; output: PrResult<string> }
    'prs.order': { input: {}; output: PrOrder }
    'prs.current': { input: {}; output: string | null }
  }
}
