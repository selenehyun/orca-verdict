import 'orca'

declare module 'orca' {
  export type PrTab = 'review' | 'mine' | 'all'
  /** The review tab has four lists: limited to requested reviews or not, each without the PRs being worked on or, as `…All`, with them. */
  export type PrListKey = PrTab | 'needsReview' | 'reviewAll' | 'needsReviewAll'
  export type SidebarPr = {
    number: number
    title: string
    author: string
    created?: number
    updated?: number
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
  export type PrView = { tab: PrTab; search: string; offsets: Record<string, number>; groups: Partial<Record<PrListKey, number>> }
  export type PrList = Partial<Record<PrListKey, PrSnapshot>>
  export type PrRead = { account: string; list: PrList; current: string | null }
  /** Repositories (owner/repo) in the order their groups go first: the focused workspace's, then those of PRs opened lately. */
  export type PrOrder = { focused: string | null; recent: string[] }
  /** Projects of the running `prs.read` that asked with this number, as they arrive. `start`: every project of the list, in its order. */
  export type PrPart = { read: number; projects: PrProject[]; start?: { more: boolean } }
  export type PrResult<T> = { ok: true; value: T } | { ok: false; error: string }

  interface PluginPanelEvents {
    'prs.active': string | null
    'prs.opened': null
    'prs.part': PrPart
    /** A review was sent in this repository, or its PR `merged` was merged. */
    'prs.reviewed': { account: string; key: string; merged?: number }
  }
  interface PluginRequests {
    'prs.cache': {
      input: { tab?: PrListKey; view?: PrView; clear?: true; hidden?: HiddenRepo[] }
      output: { view?: PrView; account?: string; page?: PrSnapshot; offset?: number }
    }
    'prs.account': { input: {}; output: PrResult<string> }
    /** `hidden` projects are not read. `missing`: the kept list is fresh, so read only the projects it lacks. */
    'prs.read': { input: { tab: PrListKey; account?: string; offset?: number; read?: number; hidden?: HiddenRepo[]; missing?: boolean }; output: PrResult<PrRead> }
    'prs.more': { input: { account: string; tab: PrListKey; key: string; after: string }; output: PrResult<PrProject> }
    'prs.open': { input: { account: string; key: string; number: number }; output: PrResult<string> }
    'prs.order': { input: {}; output: PrOrder }
    'prs.current': { input: {}; output: string | null }
  }
}
