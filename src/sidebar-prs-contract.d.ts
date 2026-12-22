import 'orca'

declare module 'orca' {
  export type PrTab = 'review' | 'mine' | 'all'
  export type PrAttention = 'failed' | 'changes' | 'commits' | 'draft'
  export type SidebarPr = { number: number; title: string; author: string; updated: number; attention: PrAttention[] }
  export type PrProject = { key: string; name: string; count: number; rows: SidebarPr[]; next: string | null; error: string | null }
  export type PrSnapshot = { at: number; projects: PrProject[]; warning: string | null; more?: boolean }
  export type PrList = Partial<Record<PrTab, PrSnapshot>>
  export type PrRead = { account: string; list: PrList; current: string | null }
  export type PrResult<T> = { ok: true; value: T } | { ok: false; error: string }

  interface PluginPanelEvents { 'prs.active': string | null }
  interface PluginRequests {
    'prs.account': { input: {}; output: PrResult<string> }
    'prs.read': { input: { tab: PrTab; account?: string; offset?: number }; output: PrResult<PrRead> }
    'prs.more': { input: { account: string; tab: PrTab; key: string; after: string }; output: PrResult<PrProject> }
    'prs.open': { input: { account: string; key: string; number: number }; output: PrResult<string> }
    'prs.current': { input: {}; output: string | null }
  }
}
