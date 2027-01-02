import { waitForQuestion } from './question-wait'
import { FACTS, safeSuggestionLabel, typingSteps, visibleSuggestions, type PrFacts, type PrSuggestion } from '../src/pr-suggestions'
import { atom, Badge, Box, Button, Callout, Checkbox, Collapsible, EmptyState, env, Heading, IconButton, Image, Input, List, ListItem, on, plugin, read, RelativeTime, Row, Separator, set, settings, Skeleton, Spinner, Stack, storage, Text, update, type Atom, type JsonValue, type OrcaNode, type PanelContext } from 'orca'
import { applied, atFirst, builtIns, MOST, MOST_ASKED, savedFilters, searchOf, setOf, undone, wordsOf } from '../src/pr-filters'
import { applyOrder, orderIssue, savedOrders, SORTS, sortedListKey, sortOf, validSort, type OrderChange, type Orders } from '../src/pr-sort'
import { hiddenRepos, IN_PROGRESS_SETTING, inProgressLabels, rehide, withoutMerged } from '../src/pr-labels'
import { combineHits, currentSearch, localHits, searchInput } from '../src/pr-search'
import { codeOf, resolveLocale, setLocale, t, text } from '../src/i18n'
import type { HiddenRepo, PrFilter, PrList, PrListKey, PrOrder, PrProject, PrRead, PrResult, PrSearchHit, PrSearchPage, PrSnapshot, PrTerm, PrView, SidebarPr } from 'orca'

/** The worker keeps as many, one for each set of filters used last. */
const LISTS = 6
const view = atom<PrView>({ search: '', offsets: {}, groups: {} })
// Not `persist: 'storage'`: Orca holds the panel's first draw until such an atom has loaded.
const folded = atom<Record<string, boolean>>({})
// Orca hands `persist: 'plugin'` values over with the message every first draw waits for anyway, so these copies of
// what was last saved cost no wait. Other windows' changes do not reach them: read them in setup() only.
const lastFilters = atom<PrFilter[] | null>('prs.lastFilters', null, { persist: 'plugin' })
const filters = savedChoice('prs.filters', lastFilters, savedFilters, filtersChanged, loadFilters)
/** The list of filters is open. */
const choosing = atom(false)
const choosingSort = atom(false)
const sortAnchor = atom<{ value: string; key: string } | null>(null)
const lastSort = atom<Orders | null>('prs.lastSort', null, { persist: 'plugin' })
let applyingChoices = false
const sorting = savedChoice('prs.sort', lastSort, savedOrders, (now, before) => {
  if (askedForHints) refreshAskHints()
  if (applyingChoices) return
  const all = filters.value() ?? []
  const search = searchOf(setOf(all))
  changeList(sortedListKey(search, sortOf(now)), sortedListKey(search, sortOf(before)), all)
})
const ordersNow = () => sorting.value() ?? savedOrders(null)
const sortNow = () => sortOf(ordersNow())
const editOrders = (edit: (saved: Orders) => Orders) => sorting.press(edit(ordersNow()), edit)
/** The filter being edited and what is typed so far: a field left alone follows the filter. Kept while the list of filters is closed. */
const editing = atom<{ id: string; name?: string; description?: string } | null>(null)
/** What the person writes to change the filters. */
const wish = atom('')
const askHint = atom('')
const suggestionCache = new Map<string, PrSuggestion[] | number>()
let hintExamples: PrSuggestion[] = []
let hintLabel: string | undefined
let hintRedundant: PrTerm[] = []
let hintAccount = ''
let hintTexts: string[] = []
let hintRequest: AbortController | undefined
let askedForHints = false
/** What the box shows at each step of typing each example. */
let sentences: string[][] = []
let sentenceIndex = 0
let stepIndex = 0
/** Starts at the clock in ms and grows by one per sentence, which takes seconds: a new load starts above the old one.
 *  After a clock set back, sentences stand whole until it catches up or Orca restarts. */
let hintId = Date.now()
/** Kept when another window types: this one then stays at its whole sentence. */
let hintTyping: { id: number; heard: { dispose(): void } } | undefined
/** The words the agent works on, or why nothing came of them. */
const asking = atom<{ text: string; problem?: string; quiet?: boolean } | null>(null)
let filterQuestion: AbortController | undefined
/** The last delete or change in words, with the filters before and after it: Undo takes all of it back. */
const undoable = atom<{ before: PrFilter[]; after: PrFilter[]; text?: string; order?: { id: string; before: Orders; after: Orders; line: string } } | null>(null)
/** What a filter asks for by itself. */
const termsOf = ({ terms }: PrFilter) => searchOf({ show: [terms], narrow: [] })
/** PRs of each filter of the first group alone, by its `termsOf`, as GitHub counted them last. `at` is 0 once they may be wrong. */
const counts = atom<{ at: number; of: Record<string, number> }>({ at: 0, of: {} })
const counting = atom(true)
const lastHidden = atom<HiddenRepo[] | null>('prs.lastHidden', null, { persist: 'plugin' })
const hidden = savedChoice('prs.hidden', lastHidden, hiddenRepos, hiddenChanged)
const hiddenOpen = atom(false)
/** `tab` is what 0.10.0 left there, for `loadFilters`. */
const lastView = atom<{ tab?: string; search: string } | null>('prs.lastView', null, { persist: 'plugin' })
// What 0.10.0 last drew. Only the first draw after its update reads these three.
const lastAssigned = atom<boolean | null>('prs.lastAssigned', null, { persist: 'plugin' })
const lastHideInProgress = atom<boolean | null>('prs.lastHideInProgress', null, { persist: 'plugin' })
const lastLabels = atom<string[] | null>('prs.lastLabels', null, { persist: 'plugin' })
const state = atom<PrRead>({ account: '', list: {}, current: null })
/** The list chosen to show during a filter or sort change. `all`: no filter chose what it shows. */
const keptList = atom<{ key: PrListKey; all: boolean } | null>(null)
// Taken while the panel is hidden or when the workspace changes, never on a press or a refresh: rows must not move under the pointer.
const order = atom<PrOrder>({ focused: null, recent: [] })
const busy = atom(true)
/** The running refresh was asked for by the person. */
const manual = atom(false)
/** Loading rows cover the chosen list: the Refresh button was pressed, or it was old when its choice was made. */
const refreshRows = atom(false)
const error = atom('')
/** The row that opens last: the one being opened, or the one pressed meanwhile. */
const opening = atom('')
const openError = atom<{ id: string; message: string } | null>(null)
const more = atom('')
const found = atom<{ query: string; account: string; result: PrSearchPage } | null>(null)
const searchError = atom('')
const searchPending = atom(false)
const searchKeys = atom<string[] | null>(null)
const displayedSearch = atom('')
let searchRead = 0
const searchOffsets = atom({ exact: 0, open: 0, closed: 0 })
type SearchRequest = { account: string; query: string; page?: { section: 'open' | 'closed'; after: string } }
let wantedSearch = ''
const hitId = (pr: PrSearchHit) => `${pr.key}#${pr.number}`
const requestSearch = currentSearch(async ({ account, query, page }: SearchRequest, signal) => {
  let shown = !!page
  const show = () => {
    if (shown) return
    shown = true
    set(displayedSearch, query)
    set(searchKeys, null)
    set(found, null)
    set(searchOffsets, { exact: 0, open: 0, closed: 0 })
    set(searchError, '')
    set(searchPending, true)
  }
  const readId = ++searchRead
  const scope = plugin.on('prs.searchScope', part => {
    if (!signal.aborted && part.read === readId) {
      show()
      set(searchKeys, part.keys)
    }
  })
  try {
    const result = await plugin.request('prs.search', { account, query, read: readId, hidden: hidden.value() ?? [], ...(page && { page }) }, { signal, timeoutMs: 35_000 })
    if (signal.aborted || account !== read(state).account || query !== read(view).search.trim()) return
    show()
    if (!result.ok) {
      if (accountFailure(result.error)) fail(result.error)
      else set(searchError, result.error)
      return
    }
    const before = read(found)
    const next = result.value
    if (next.projectKeys) set(searchKeys, next.projectKeys)
    const latest = new Set((page && !next.restarted ? next[page.section].rows :
      [...next.exact, ...next.open.rows, ...next.closed.rows]).map(hitId))
    const unseen = (pr: PrSearchHit) => !latest.has(hitId(pr))
    if (page && before && next.restarted) {
      for (const section of ['open', 'closed'] as const) {
        const kept = before.result[section].rows.filter(pr => unseen(pr) && next.projectKeys?.includes(pr.key))
        next[section].rows = combineHits(next[section].rows, kept)
      }
      next.exact = combineHits(next.exact, before.result.exact.filter(pr => unseen(pr) && next.projectKeys?.includes(pr.key)))
      set(found, { account, query, result: next })
    } else if (page && before) {
      const section = next[page.section]
      const previous = before.result[page.section]
      const rows = combineHits(section.rows, previous.rows)
      const other = page.section === 'open' ? 'closed' : 'open'
      set(found, { account, query, result: {
        ...before.result, exact: before.result.exact.filter(unseen),
        [other]: { ...before.result[other], rows: before.result[other].rows.filter(unseen) },
        limited: before.result.limited || next.limited,
        ...(next.truncated && { truncated: true }),
        failed: next.failed,
        missing: [...(before.result.missing ?? []).filter(part => part.section !== page.section), ...(next.missing ?? [])],
        [page.section]: { ...section, count: previous.count + section.count, rows }
      } })
    } else {
      set(searchOffsets, { exact: 0, open: 0, closed: 0 })
      set(found, { account, query, result: next })
    }
  } catch (e) {
    if (!signal.aborted) {
      show()
      set(searchError, String(e))
    }
  } finally {
    scope.dispose()
    if (!signal.aborted) set(searchPending, false)
  }
})

function syncSearch(query: string, account: string, immediate = false) {
  const next = JSON.stringify([query, account, hidden.value()])
  if (next === wantedSearch && !immediate) return
  wantedSearch = next
  if (!query || !account) {
    set(displayedSearch, '')
    set(searchPending, false)
  }
  requestSearch(account && query ? { account, query } : undefined, immediate ? 0 : undefined)
}

const moreError = atom<{ id: string; message: string } | null>(null)
/** Projects that turned out empty during this read keep their heading until it ends, so they leave the list in one move. */
const held = atom<string[]>([])
const PAGE = 20
const FRESH_MS = 5 * 60_000
const SAVED_WAIT_MS = 2000
let visibility: PanelContext['visible']
let panelSignal: AbortSignal
let visible = false
let countTurn = 0
/** What the counts were asked for. */
let counted = ''
let request: AbortController | undefined
/** A choice changed and its list has yet to be read, even after hiding or a failed request. */
let choicePending = false
/** The last complete list with PRs shown before the choice changed. */
let leftKey: PrListKey | undefined
let checking: Promise<PrResult<string>> | undefined
let lastRead = Date.now()
let hidAt = 0
let orderAsked = 0
let orderTaken = 0
let workspace: string | null | undefined
let reviewRevision = 0
let currentRevision = 0
let accountRevision = 0
/** The row whose request runs, and the last other one pressed meanwhile: it opens once that request ends. */
let running = ''
let pressed: [Pick<PrProject, 'key'>, SidebarPr, (true | undefined)?] | undefined
let recovery: Promise<void>
let viewEdits: Partial<PrView> | undefined
let foldEdits = 0

const refreshing = () => read(manual) && read(busy)
/** Not every project is in: still being read, or left so by a read that failed or was stopped. */
const loading = (page: PrSnapshot) => page.projects.some(p => p.loading)
const recentList = (page?: PrSnapshot) => !!page?.at && !page.stale && Date.now() - page.at < FRESH_MS && !loading(page)
// An empty list cannot answer for another choice.
const keepable = (page?: PrSnapshot) => recentList(page) && page?.projects.some(p => p.rows.length)
// Age counts only when a read starts: rows on screen must not leave while it runs.
function keptFor(key: PrListKey, list: PrList) {
  const kept = read(keptList)
  return kept && kept.key !== key && list[kept.key]?.projects.some(p => p.rows.length) ? kept : null
}
const setNow = () => setOf(filters.value() ?? [])
const keyNow = () => sortedListKey(searchOf(setNow()), sortNow())
const showsAll = (all: PrFilter[] | null) => !setOf(all ?? []).show.length
/** Adds a list. The ones longest unread make room. */
function withList(list: PrList, key: PrListKey, page: PrSnapshot): PrList {
  const { [key]: _, ...others } = list
  const names = Object.keys(others)
  for (const name of names.slice(0, Math.max(0, names.length + 1 - LISTS))) delete others[name]
  return { ...others, [key]: page }
}
const changedLists = (list: PrList, change: (page: PrSnapshot) => PrSnapshot): PrList =>
  Object.fromEntries(Object.entries(list).map(([key, page]) => [key, page && change(page)]))

function showView(value: PrView) {
  set(view, value)
  const last = read(lastView)
  if (last?.search !== value.search) set(lastView, { ...last, search: value.search })
}

function saveView(value: PrView) {
  showView(value)
  void plugin.request('prs.cache', { view: value }, { signal: panelSignal }).catch(() => {})
}

// A search before the saved view arrives wins over it.
function editView(change: Partial<PrView>) {
  viewEdits = { ...viewEdits, ...change }
  saveView({ ...read(view), ...change })
}

async function loadFolds() {
  const edits = foldEdits
  try {
    const saved = await storage.get('prs.folded')
    // A fold made during the read is newer than its answer.
    if (edits === foldEdits) set(folded, (saved ?? {}) as Record<string, boolean>)
  } catch (e) {
    console.error(e)
  }
}

function saveFolds(value: Record<string, boolean>) {
  foldEdits++
  set(folded, value)
  void storage.set('prs.folded', value).catch(() => {})
}

async function loadOrder(wanted = () => true) {
  const signal = panelSignal
  const turn = ++orderAsked
  const next = await plugin.request('prs.order', {}, { signal }).catch(() => null)
  if (!next || signal.aborted || turn < orderTaken || !wanted()) return
  orderTaken = turn
  set(order, next)
}

const loadHiddenOrder = () => void loadOrder(() => !visible)
/** A list drawn without any order keeps its place: a late first answer waits for the next switch or showing.
 *  Once an order was taken, a newer answer only differs when the person has moved meanwhile. */
const loadFirstOrder = () => loadOrder(() => !visible || !!orderTaken || !Object.keys(read(state).list).length)

function clear() {
  accountRevision++
  wantedSearch = ''
  requestSearch()
  set(found, null)
  set(searchPending, false)
  set(searchError, '')
  pressed = undefined
  set(opening, running)
  set(state, { account: '', list: {}, current: null })
  set(keptList, null)
  countTurn++
  counted = ''
  set(counts, { at: 0, of: {} })
  saveView({ ...read(view), offsets: {}, groups: {} })
  set(openError, null)
  set(moreError, null)
}

function accountFailure(message: string) {
  return ['prs.account', 'gh.err.auth', 'gh.err.noGh'].includes(codeOf(message) ?? '')
}

function fail(message: string) {
  request?.abort()
  clear()
  void plugin.request('prs.cache', { clear: true }, { signal: panelSignal }).catch(() => {})
  set(error, message)
  set(refreshRows, false)
  set(busy, false)
}

async function refresh(force = false, groupPage?: number, button = false) {
  if (!read(visibility)) return
  request?.abort()
  const signal = (request = new AbortController()).signal
  const choice = read(keptList)
  const { list } = read(state)
  const own = list[keyNow()]
  if (choice && !keepable(list[choice.key])) set(keptList, { ...choice, key: keyNow() })
  set(manual, force || !!choice)
  set(refreshRows, button || (!!choice && !!own?.at && !recentList(own)))
  set(held, [])
  set(busy, true)
  set(error, '')
  const revisionAtStart = reviewRevision
  try {
    await recovery
    if (signal.aborted) return
    const { groups } = read(view)
    const wanted = setNow()
    const sort = sortNow()
    const selected = sortedListKey(searchOf(wanted), sort)
    const revision = currentRevision
    let offset = groupPage ?? groups[selected] ?? 0
    const verified = await (checking = plugin.request('prs.account', {}, { signal }))
    if (signal.aborted) return
    if (!verified.ok) {
      if (accountFailure(verified.error)) return fail(verified.error)
      set(error, verified.error)
      return
    }
    const account = verified.value
    const before = read(state).account
    if (before !== account) {
      clear()
      offset = 0
      set(state, { ...read(state), account })
      // Another account has other recent projects. Not awaited: a stuck answer must not hold the list.
      if (before) set(order, { ...read(order), recent: [] })
      void loadFirstOrder()
    }
    const page = read(state).list[selected]
    const fresh = !force && !choicePending && !!page && !page.stale && Date.now() - page.at < FRESH_MS
    if (fresh && !loading(page)) {
      const current = await plugin.request('prs.current', {}, { signal }).catch(() => null)
      if (!signal.aborted && currentRevision === revision) set(state, { ...read(state), current })
      return
    }
    /** False when the read is for another group page, which then becomes the shown one. */
    const samePage = () => {
      const saved = read(view)
      if (offset === (saved.groups[selected] ?? 0)) return true
      saveView({ ...saved, groups: { ...saved.groups, [selected]: offset },
        offsets: Object.fromEntries(Object.entries(saved.offsets).filter(([key]) => !key.startsWith(selected + ':'))) })
      return false
    }
    const id = ++lastRead
    const kept = read(keptList)
    const whole = button || (kept && (kept.key !== selected || !!page?.at))
    const parts = plugin.on('prs.part', part => {
      if (part.read !== id || signal.aborted || whole) return
      const value = read(state)
      let page = value.list[selected]
      if (part.start) {
        if (!samePage()) page = undefined
        // A project without PRs in the list before is only named once it has some.
        const none = leftKey === undefined ? [] : value.list[leftKey]?.projects.filter(p => !p.loading && !p.count) ?? []
        const known = new Map([...none, ...page?.projects ?? []].map(p => [p.key, p]))
        const projects = withoutHidden(part.projects).map(p => known.get(p.key) ?? p)
        set(held, projects.filter(p => p.loading || p.count).map(p => p.key))
        page = { at: 0, warning: null, ...page, ...part.start, projects }
      } else if (page) {
        const arrived = new Map(part.projects.map(p => [p.key, p]))
        page = { ...page, projects: page.projects.map(p => arrived.get(p.key) ?? p) }
      }
      if (page) set(state, { ...value, list: withList(value.list, selected, page) })
    })
    const result = await plugin.request('prs.read', { filters: wanted, ...(sort !== 'updated-desc' && { sort }), account, offset, read: id, hidden: hidden.value() ?? [], missing: fresh }, { signal, timeoutMs: 120000 })
      .finally(() => parts.dispose())
    if (signal.aborted) return
    if (!result.ok) {
      if (accountFailure(result.error)) return fail(result.error)
      set(error, result.error)
      return
    }
    if (result.value.account !== account) return fail(t('prs.account'))
    const answer = result.value.list[selected]
    if (!answer) return
    const next = { ...answer, projects: withoutHidden(answer.projects) }
    const previous = read(state)
    set(state, { account, list: withList(previous.list, selected, revisionAtStart !== reviewRevision ? { ...next, stale: true } : next),
      current: currentRevision === revision ? result.value.current : previous.current })
    samePage()
    if (!answer.stale && !loading(answer)) choicePending = false
  } catch (e) {
    if (!signal.aborted) set(error, String(e))
  } finally {
    if (!signal.aborted) {
      set(keptList, null)
      set(refreshRows, false)
      set(held, [])
      set(busy, false)
      void loadCounts(force)
      if (revisionAtStart !== reviewRevision) void refresh()
    }
  }
}

/** Asks how many PRs each filter of the first group has by itself, after the list and never instead of it. */
async function loadCounts(force = false) {
  const { account } = read(state)
  const signal = panelSignal
  const all = filters.value() ?? []
  const { narrow } = setOf(all)
  const asked = all.filter(filter => filter.group === 'show')
  const lists = asked.map(filter => ({ show: [filter.terms], narrow }))
  const what = JSON.stringify([account, lists, (hidden.value() ?? []).map(repo => repo.key)])
  if (!force && what === counted && read(counts).at > Date.now() - FRESH_MS) return
  const turn = ++countTurn
  const answer = account && asked.length ? await plugin.request('prs.counts', { account, lists, hidden: hidden.value() ?? [] }, { signal }).catch(() => null) : null
  if (signal.aborted || turn !== countTurn) return
  if (answer?.ok) {
    counted = what
    set(counts, { at: Date.now(), of: Object.fromEntries(asked.map((filter, i) => [termsOf(filter), answer.value[i]!])) })
  } else if (what !== counted) set(counts, { at: 0, of: {} })
  set(counting, false)
}

export function setup(ctx: PanelContext) {
  visibility = ctx.visible
  panelSignal = ctx.signal
  visible = false
  wantedSearch = ''
  const cached = (slot?: number) => plugin.request('prs.cache', slot === undefined ? {} : { slot }, { signal: ctx.signal }).catch(() => null)
  viewEdits = undefined
  running = ''
  pressed = undefined
  set(opening, '')
  workspace = undefined
  orderTaken = 0
  hidAt = 0
  counted = ''
  choicePending = false
  leftKey = undefined
  set(keptList, null)
  set(refreshRows, false)
  set(editing, null)
  set(wish, '')
  hintRequest = undefined
  clearAskHints()
  suggestionCache.clear()
  set(asking, null)
  set(undoable, null)
  // Another window can change any of them.
  ctx.subscriptions.push(storage.onDidChange(({ key }) => {
    for (const saved of [filters, hidden, sorting]) if (key === saved.key) void saved.load()
    if (key === 'prs.folded') void loadFolds()
  }))
  const [labels, assignedOnly, hideInProgress] = [read(lastLabels), read(lastAssigned), read(lastHideInProgress)]
  if (!read(lastFilters) && labels && assignedOnly !== null && hideInProgress !== null)
    set(lastFilters, builtIns({ tab: read(lastView)?.tab, assignedOnly, hideInProgress, labels }))
  filters.start()
  sorting.start()
  hidden.start()
  const hiddenBefore = read(lastHidden) ?? []
  set(view, { ...read(view), search: read(lastView)?.search ?? '' })
  const stored = new Promise<void>(resolve => {
    const late = setTimeout(resolve, SAVED_WAIT_MS)
    void Promise.all([filters.load(), sorting.load(), hidden.load(), loadFolds(), loadFirstOrder()]).then(() => { clearTimeout(late); resolve() })
  }).then(() => {
    if (ctx.signal.aborted) return
    // Unreadable or stuck storage or settings.
    filters.settle()
    sorting.settle()
    // The copy may be old: without the saved list nothing stays hidden, so no review request is missed.
    hidden.settle(true)
  })
  recovery = Promise.all([cached(), ...Array.from({ length: LISTS }, (_, slot) => cached(slot))]).then(async ([saved, ...pages]) => {
    await stored
    if (ctx.signal.aborted) return
    if (saved?.view) {
      if (viewEdits) saveView({ ...saved.view, ...viewEdits })
      else showView(saved.view)
    }
    const account = pages.find(entry => entry?.account)?.account
    if (!account) return
    const list: PrList = {}
    const groups = { ...read(view).groups }
    for (const cached of pages) {
      if (cached?.account !== account || !cached.page || cached.key === undefined) continue
      list[cached.key] = { ...cached.page, projects: rehide(cached.page.projects, hiddenBefore, hidden.value() ?? []) }
      if (cached.offset !== undefined) groups[cached.key] = cached.offset
    }
    // Closing the sidebar unloads it: a choice made right before, or in another window since, was not read yet.
    const [last] = Object.entries(list).sort(([, a], [, b]) => (b?.at ?? 0) - (a?.at ?? 0))
    if (last && last[0] !== keyNow()) choicePending = true
    set(view, { ...read(view), groups })
    set(state, { account, list, current: read(state).current })
  })
  // Starting a running read over would only make the person wait again, unless the account is another one by now.
  // One check at a time. An event during one waits for it and asks again: the account may have changed since it was asked.
  let waiting = false
  const focus = async () => {
    if (!visible || waiting || (read(busy) && !read(state).account)) return
    waiting = true
    await checking?.catch(() => {})
    waiting = false
    if (!visible) return
    if (read(busy)) {
      const now = await (checking = plugin.request('prs.account', {}, { signal: ctx.signal })).catch(() => null)
      const { account } = read(state)
      if (!now || !account || (now.ok ? now.value === account : !accountFailure(now.error))) return
    }
    void refresh()
  }
  globalThis.addEventListener?.('focus', focus)
  ctx.subscriptions.push(on('workspace.changed', ({ context }) => {
    // Also sent when a terminal opens, closes or is renamed.
    const id = context && (context.workspaceId ?? `${context.displayName}\n${context.branch}`)
    if (id !== workspace) {
      // The first one tells where the person is now: mostly the workspace already asked for.
      void (workspace === undefined ? loadFirstOrder() : loadOrder())
      workspace = id
    }
    focus()
  }))
  ctx.subscriptions.push(plugin.on('prs.opened', loadHiddenOrder))
  ctx.subscriptions.push(plugin.on('prs.active', current => {
    currentRevision++
    set(state, { ...read(state), current })
  }))
  ctx.subscriptions.push(plugin.on('prs.reviewed', async ({ account, key, merged }) => {
    await recovery
    if (ctx.signal.aborted) return
    const value = read(state)
    if (account !== value.account) return
    reviewRevision++
    const gone = new Set(merged ? [`${key}#${merged}`] : [])
    const list = changedLists(value.list, page => page.projects.some(p => p.key === key)
      ? { ...page, stale: true, projects: page.projects.map(p => withoutMerged(p, gone)) } : page)
    set(state, { ...value, list })
    // The lists know of the merge before GitHub's search does.
    update(counts, value => ({ ...value, at: 0 }))
    if (visible && !read(busy) && list[keyNow()]?.stale) void refresh()
  }))
  return () => {
    hintRequest?.abort()
    clearAskHints()
    visible = false
    requestSearch()
    request?.abort()
    globalThis.removeEventListener?.('focus', focus)
  }
}

/** The saved filters, or once after the update to them what the tab, the two checkboxes and the setting said before.
 *  shortcut: reads what 0.10.0 saved, remove with `OldChoices` once nobody updates straight from 0.10.0. */
async function loadFilters() {
  const saved = await storage.get('prs.filters')
  if (saved !== null) return saved
  const [assignedOnly, hideInProgress, setting] = await Promise.all([storage.get('prs.assignedOnly'), storage.get('prs.hideInProgress'), settings.get(IN_PROGRESS_SETTING)])
  const moved = builtIns({ tab: read(lastView)?.tab, assignedOnly, hideInProgress, labels: inProgressLabels(setting) })
  await storage.set('prs.filters', moved).catch(() => {})
  return moved
}

function filtersChanged(now: PrFilter[], before: PrFilter[]) {
  hintRedundant = []
  if (askedForHints) refreshAskHints()
  if (applyingChoices) return
  const [key, old] = [now, before].map(all => sortedListKey(searchOf(setOf(all)), sortNow())) as [string, string]
  if (key === old) {
    // One that came back or asks for something else may have no count. A running refresh counts when it ends.
    if (visible && !read(busy) && now.some(filter => filter.group === 'show' && read(counts).of[termsOf(filter)] === undefined)) void loadCounts()
    return
  }
  changeList(key, old, before)
}

function changeList(key: PrListKey, old: PrListKey, before: PrFilter[]) {
  if (key === old) return
  choicePending = true
  const { list } = read(state)
  const previous = keptFor(old, list) ?? { key: old, all: showsAll(before) }
  const page = list[previous.key]
  if (page && !loading(page)) leftKey = page.projects.some(p => p.count) ? previous.key : undefined
  set(keptList, !recentList(list[key]) && keepable(page)
    ? previous : { key, all: showsAll(filters.value()) })
  if (visible) void refresh()
}

function changeFilter(id: string, change: Partial<PrFilter>) {
  editFilters(all => all.map(filter => filter.id === id ? { ...filter, ...change } : filter))
}

const editFilters = (edit: (all: PrFilter[]) => PrFilter[]) => filters.press(edit(filters.value() ?? []), edit)

function saveWords() {
  const typed = read(editing)
  if (!typed || (typed.name !== undefined && !wordsOf(typed).name)) return
  editFilters(all => all.map(filter => {
    if (filter.id !== typed.id) return filter
    const { name, description, ...rest } = filter
    // The built-in words are not saved as the person's own: they follow the language.
    return { ...rest, ...wordsOf({ name: typed.name?.trim() === nameOf(rest) ? '' : typed.name ?? name, description: typed.description?.trim() === hintOf(rest) ? '' : typed.description ?? description }) }
  }))
  set(editing, null)
}

function deleteFilter({ id }: PrFilter) {
  const before = filters.value() ?? []
  const without = (all: PrFilter[]) => all.filter(filter => filter.id !== id)
  set(undoable, { before, after: without(before) })
  set(editing, null)
  editFilters(without)
}

function undo() {
  const last = read(undoable)
  if (!last) return
  set(undoable, null)
  const change = last.order
  const restore = change && ((orders: Orders) => {
    if (JSON.stringify(orders.made.find(order => order.id === change.id)) !==
      JSON.stringify(change.after.made.find(order => order.id === change.id))) return orders
    const order = change.before.made.find(order => order.id === change.id) ?? null
    const rolledBack = applyOrder(orders, { id: change.id, order })
    if (!rolledBack) return orders
    if (order && !change.after.made.some(entry => entry.id === change.id)) {
      rolledBack.made.pop()
      rolledBack.made.splice(change.before.made.indexOf(order), 0, order)
    }
    return { ...rolledBack, selected: orders.selected === change.after.selected ? change.before.selected :
      orders.selected === change.id && !order ? 'updated-desc' : orders.selected }
  })
  applyChoices(all => undone(all, last.before, last.after), restore)
}

function applyChoices(edit: (all: PrFilter[]) => PrFilter[], orders?: (saved: Orders) => Orders) {
  const before = filters.value() ?? []
  const after = edit(before)
  const oldKey = keyNow()
  applyingChoices = !!orders
  try {
    if (JSON.stringify(before) !== JSON.stringify(after)) editFilters(edit)
    if (orders) editOrders(orders)
  } finally { applyingChoices = false }
  if (orders) {
    if (oldKey !== keyNow()) changeList(keyNow(), oldKey, before)
    else filtersChanged(after, before)
  }
}

function orderChanged(change: OrderChange, before: Orders, after: Orders) {
  const line = change.order ? t('prs.sortApplied', { name: change.order.name, criterion: t(`prs.sort.${change.order.sort}`) }) :
    t('prs.sortDeleted', { name: before.made.find(order => order.id === change.id)?.name ?? '' })
  return { id: change.id, before, after, line }
}

function editMadeOrder(id: string, name?: string) {
  const before = ordersNow()
  const found = before.made.find(order => order.id === id)
  if (!found) return
  const order = name === undefined ? null : { ...found, name }
  const changed = applyOrder(before, { id, order })
  if (!changed) return
  const after = order ? { ...changed, selected: before.selected } : changed
  const all = filters.value() ?? []
  set(undoable, { before: all, after: all, order: orderChanged({ id, order }, before, after) })
  set(editing, null)
  editOrders(saved => {
    const existing = saved.made.find(entry => entry.id === id)
    if (!existing) return saved
    const updated = applyOrder(saved, { id, order: name === undefined ? null : { ...existing, name } })
    return updated && name !== undefined ? { ...updated, selected: saved.selected } : updated ?? saved
  })
}

function askHintsCanRun() {
  const asked = read(asking)
  const edited = read(editing)
  return !panelSignal.aborted && read(visibility) && read(choosing) && !read(wish) && (!asked || !!asked.problem) &&
    !(edited && filters.value()?.some(({ id }) => id === edited.id))
}

function stopAskHints() {
  if (!hintTyping) return
  const { id, heard } = hintTyping
  hintTyping = undefined
  heard.dispose()
  // Orca does not tell the worker of a request given up here.
  void plugin.request('prs.hintStep', { id, waits: [] }).catch(() => {})
}

function clearAskHints() {
  hintAccount = ''
  stopAskHints()
  askedForHints = false
  hintExamples = []
  hintTexts = []
  sentences = []
  sentenceIndex = stepIndex = 0
  set(askHint, '')
}

function refreshAskHints(report = false) {
  const locale = resolveLocale(env.locale)
  const rejected: Partial<Record<'label' | 'width' | 'duplicate' | 'limit' | 'order' | 'unchanged', number>> = {}
  const texts = hintAccount === read(state).account
    ? visibleSuggestions(hintExamples, filters.value() ?? [], ordersNow(), locale, hintLabel, hintRedundant,
      report ? reason => { rejected[reason] = (rejected[reason] ?? 0) + 1 } : undefined)
    : []
  if (Object.keys(rejected).length) void plugin.request('prs.hintRejected', rejected, { signal: panelSignal }).catch(() => {})
  if (JSON.stringify(texts) === JSON.stringify(hintTexts)) return
  const current = hintTexts[sentenceIndex]
  const index = current ? texts.indexOf(current) : -1
  stopAskHints()
  hintTexts = texts
  sentenceIndex = Math.max(0, index)
  if (index < 0) {
    stepIndex = 0
    set(askHint, '')
  }
  sentences = texts.map(hint => typingSteps(hint, locale))
  syncAskHints()
}

function setFiltersOpen(open: boolean) {
  set(choosing, open)
  if (!open) clearAskHints()
}

async function loadAskHints() {
  if (askedForHints || hintRequest || !read(choosing) || !read(visibility) || panelSignal.aborted) return
  const all = filters.value()
  const current = read(state)
  const page = current.list[keyNow()]
  if (!all || !page?.at || loading(page)) return
  const rows = page.projects.flatMap(project => project.rows)
  const complete = !read(view).groups[keyNow()] && !page.more && !page.warning && page.projects.every(project =>
    !project.next && !project.error && project.count === project.rows.length)
  askedForHints = true
  const counts = new Map<string, number>()
  for (const row of rows) for (const { name } of row.labels ?? [])
    counts.set(name, (counts.get(name) ?? 0) + 1)
  const ranked = [...counts].filter(([name, count]) =>
    count >= 2 && (!complete || count < rows.length) && safeSuggestionLabel.test(name) &&
    !all.some(filter => filter.terms.some(term => term.field === 'label' && term.values.some(value => value.toLowerCase() === name.toLowerCase()))))
    .sort(([left, a], [right, b]) => b - a || left.localeCompare(right))
  const label = ranked[0]?.[0]
  const old = Date.now() - 7 * 86_400_000
  const having = (test: (row: SidebarPr) => boolean) => rows.filter(test).length
  const facts: PrFacts = {
    complete, shown: rows.length,
    drafts: having(row => row.review === 'draft'),
    failing: having(row => row.checks === 'failed'),
    changesRequested: having(row => row.review === 'changes'),
    approved: having(row => row.review === 'approved'),
    reviewRequired: having(row => row.review === 'required'),
    waiting: having(row => !row.state && row.updated !== undefined && row.updated < old),
    merged: having(row => row.state === 'merged' && row.ended !== undefined && row.ended >= old),
    bots: having(row => /^(dependabot|renovate)\[bot\]$/i.test(row.author)),
    label: ranked[0]?.[1] ?? 0
  }
  const orders = ordersNow()
  const locale = resolveLocale(env.locale)
  const lifetime = panelSignal
  const redundant: PrTerm[] = []
  if (rows.length && complete) {
    if (rows.every(row => row.review !== 'draft')) redundant.push({ field: 'draft', values: ['false'] }, { field: 'draft', not: true, values: ['true'] })
    if (rows.every(row => row.review === 'draft')) redundant.push({ field: 'draft', values: ['true'] }, { field: 'draft', not: true, values: ['false'] })
    if (current.account && rows.every(row => row.author.toLowerCase() === current.account.toLowerCase()))
      redundant.push({ field: 'author', values: ['@me'] })
  }
  const input = {
    filters: all.map(filter => ({ ...filter, name: nameOf(filter), description: hintOf(filter) })),
    orders: orders.made, selectedOrder: orders.selected, locale, facts
  }
  // A count that only grew or shrank is no reason to ask the agent again.
  const context = JSON.stringify({ ...input, facts: [complete, ...FACTS.map(fact => facts[fact] > 0)] })
  const cached = suggestionCache.get(context)
  const account = current.account
  hintAccount = account
  hintLabel = label
  hintRedundant = redundant
  if (Array.isArray(cached)) {
    hintExamples = cached
    refreshAskHints()
    return
  }
  if (cached !== undefined && cached > Date.now()) return
  const run = hintRequest = new AbortController()
  const hints = await plugin.request('prs.suggest', input, { signal: run.signal, timeoutMs: 65_000 }).catch(() => null)
  if (lifetime.aborted) return
  hintRequest = undefined
  if (!suggestionCache.has(context) && suggestionCache.size >= 8) suggestionCache.delete(suggestionCache.keys().next().value!)
  suggestionCache.set(context, hints ?? Date.now() + 30 * 60_000)
  if (!askedForHints) {
    void loadAskHints()
    return
  }
  hintExamples = hints ?? []
  refreshAskHints(true)
}

function syncAskHints() {
  if (!askHintsCanRun()) {
    stopAskHints()
    return
  }
  const done = stepIndex === sentences[sentenceIndex]?.length
  if (!sentences.length || hintTyping || (sentences.length === 1 && done)) return
  const id = ++hintId
  const sentence = done ? (sentenceIndex + 1) % sentences.length : sentenceIndex
  const whole = sentences[sentence]!
  const lessMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const steps = whole.slice(lessMotion() ? -1 : done ? 0 : stepIndex)
  const waits = steps.map((_, i) => i || !done ? 50 + Math.random() * 20 + (steps[i - 1]?.endsWith(' ') ? 40 : 0) : 2800)
  const show = (step: number) => {
    // Asked at every key: it can be switched on while a sentence is typed.
    if (lessMotion()) step = steps.length - 1
    sentenceIndex = sentence
    stepIndex = whole.length - steps.length + step + 1
    set(askHint, steps[step]!)
  }
  // Orca slows this page's own timers to one a second, so the worker keeps the time. It posts every step of one request:
  // a request for each would use up the 120 in 10 s that the list needs too.
  const heard = plugin.on('prs.hintStep', post => { if (post.id === id) show(post.step) })
  hintTyping = { id, heard }
  void plugin.request('prs.hintStep', { id, waits }, { signal: panelSignal }).then(finished => {
    if (hintTyping?.id !== id) return
    show(steps.length - 1)
    if (!finished) return
    heard.dispose()
    hintTyping = undefined
    syncAskHints()
  }, () => { if (hintTyping?.id === id) stopAskHints() })
}

/** Hands the words to the agent. Valid filter and order changes take effect together. */
async function ask() {
  const all = filters.value()
  const words = read(wish).trim()
  if (!all || !words || (read(asking) && !read(asking)!.problem)) return
  const run = filterQuestion = new AbortController()
  const signal = AbortSignal.any([panelSignal, run.signal])
  const id = crypto.randomUUID()
  set(asking, { text: words })
  const sent = all.map(filter => ({ ...filter, name: nameOf(filter), description: hintOf(filter) }))
  const sentOrders = ordersNow()
  const editingOrder = sentOrders.made.find(order => order.id === read(editing)?.id)
  const answer = await waitForQuestion(id, signal, ticket => plugin.request('prs.ask', { ...ticket, text: words, filters: sent,
    ...(sentOrders.made.length && { orders: sentOrders.made, selectedOrder: editingOrder?.id ?? sentOrders.selected }) }, { signal, timeoutMs: 120_000 }),
    id => plugin.request('question.wait', { id }, { signal, timeoutMs: 120_000 }),
    id => plugin.request('question.stop', { id }),
    quiet => { if (!signal.aborted) set(asking, { text: words, quiet }) })
    .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }))
  if (filterQuestion === run) filterQuestion = undefined
  if (signal.aborted) return
  const before = filters.value() ?? []
  const changes = answer.ok && 'changes' in answer.value ? answer.value.changes.map(step => {
    // Verdict's own words, repeated by the agent, are not the person's: they follow the language and the conditions.
    const { description, ...change } = step.change ?? {}
    return description && all.some((filter, i) => filter.id === step.id && !filter.description && sent[i]!.description === description) ? { ...step, change } : step
  }) : null
  const after = changes && applied(before, changes)
  const order = answer.ok && 'changes' in answer.value ? answer.value.order : undefined
  const oldOrders = ordersNow()
  const newOrders = order && JSON.stringify(oldOrders.made) === JSON.stringify(sentOrders.made) ? applyOrder(oldOrders, order) : null
  if (!after || (order && !newOrders) || (!newOrders && !changesIn(before, after).length)) {
    // The words stay in the box, and so does the Undo of the change before.
    set(asking, { text: words, problem: !answer.ok ? answer.error : 'refusal' in answer.value ? answer.value.refusal : t(order ? 'prs.askSortStale' : after ? 'prs.askNothing' : 'prs.askStale') })
    return
  }
  set(asking, null)
  if (read(wish).trim() === words) set(wish, '')
  set(undoable, { before, after, text: words, ...(order && newOrders && { order: orderChanged(order, oldOrders, newOrders) }) })
  applyChoices(all => applied(all, changes) ?? all, order && newOrders ? saved => applyOrder(saved, order) ?? saved : undefined)
}

/** A choice kept in storage, with a copy in `last` for the first draw. `parse` gives the default for anything not saved. */
function savedChoice<T extends JsonValue>(key: string, last: Atom<T | null>, parse: (saved: unknown) => T, changed: (now: T, before: T) => void, get: () => Promise<unknown> = () => storage.get(key)) {
  /** Null until known: nothing is drawn in a state that was not saved. */
  const shown = atom<T | null>(null)
  let known = false
  /** Presses made before the saved choice was read. */
  let edits: ((saved: T) => T)[] = []
  let turn = 0
  /** Saves under way, of this panel run only: one the last run left without an answer must not count. */
  let saves = { running: 0 }
  /** Takes the saved choice, at the start and when another window changes it. Never writes, so windows cannot chase each other. */
  async function load() {
    const signal = panelSignal
    const mine = ++turn
    const saved = await get().catch(() => undefined)
    const before = read(shown)
    // A press made meanwhile wins over what was saved before it.
    if (saved === undefined || signal.aborted || (before !== null && (mine !== turn || saves.running))) return
    const value = parse(saved)
    known = true
    set(last, value)
    if (JSON.stringify(value) === JSON.stringify(before)) return
    set(shown, value)
    // Nothing was read for an unknown choice: the first refresh waits for it.
    if (before !== null) changed(value, before)
  }
  function show(value: T) {
    const before = read(shown) ?? parse(undefined)
    set(shown, value)
    changed(value, before)
  }
  async function save() {
    if (!known) {
      const signal = panelSignal
      const saved = await get().catch(() => undefined)
      if (signal.aborted) return
      if (saved !== undefined && !known) {
        known = true
        show(edits.reduce((value, edit) => edit(value), parse(saved)))
      }
    }
    await storage.set(key, read(shown)!)
  }
  return {
    key,
    load,
    value: () => read(shown),
    start: () => { known = false; edits = []; saves = { running: 0 }; const copy = read(last); set(shown, copy === null ? null : parse(copy)) },
    /** `strict`: the copy alone does not count either. */
    settle: (strict = false) => { if (read(shown) === null || (strict && !known && !edits.length)) set(shown, parse(undefined)) },
    /** `edit` makes the same change to what is saved, for a choice that must not replace one still unread. */
    press(value: T, edit?: (saved: T) => T) {
      if (!edit) known = true
      else if (!known) edits.push(edit)
      turn++
      const run = saves
      run.running++
      show(value)
      // Read back once saved: another window's change during the save was skipped above.
      void save().then(() => true, () => false).then(saved => {
        run.running--
        if (saved) void load()
      })
    }
  }
}

const withoutHidden = (projects: PrProject[]) => rehide(projects, [], hidden.value() ?? [])

const editHidden = (edit: (repos: HiddenRepo[]) => HiddenRepo[]) => hidden.press(edit(hidden.value() ?? []), edit)

function hide({ key, name }: PrProject) {
  // The next repository's button moves under the pointer: the second click of a double-click must not hide that one too.
  // `abs`: a clock set back must not block the button.
  if (Math.abs(Date.now() - hidAt) < 500) return
  hidAt = Date.now()
  editHidden(repos => hiddenRepos([{ key, name }, ...repos]))
}

function hiddenChanged(now: HiddenRepo[], before: HiddenRepo[]) {
  const value = read(state)
  set(state, { ...value, list: changedLists(value.list, page => ({ ...page, projects: rehide(page.projects, before, now) })) })
  if (!now.length) set(hiddenOpen, false)
  // A read under way must stop asking for them.
  void plugin.request('prs.cache', { hidden: now }, { signal: panelSignal }).catch(() => {})
    .then(() => { if (visible && !read(busy) && !panelSignal.aborted) void loadCounts() })
  if (visible && before.some(repo => !now.some(({ key }) => key === repo.key))) void refresh(refreshing(), undefined, read(refreshRows))
}

async function open(project: Pick<PrProject, 'key'>, pr: SidebarPr, address?: true) {
  const id = `${project.key}#${pr.number}`
  if (running) {
    pressed = id === running ? undefined : [project, pr, address]
    set(opening, id)
    return
  }
  const { account } = read(state)
  const revision = accountRevision
  const selectionRevision = currentRevision
  const signal = panelSignal
  running = id
  set(opening, id)
  set(openError, null)
  try {
    const result = await plugin.request('prs.open', { account, key: project.key, number: pr.number, ...(address && { address }) }, { signal, timeoutMs: 120000 })
    if (signal.aborted || revision !== accountRevision) return
    if (!result.ok && accountFailure(result.error)) fail(result.error)
    else if (!result.ok) set(openError, { id, message: result.error })
    else if (selectionRevision === currentRevision) {
      currentRevision++
      set(state, { ...read(state), current: result.value })
    }
  } catch (e) {
    if (!signal.aborted && revision === accountRevision) set(openError, { id, message: String(e) })
  } finally {
    if (!signal.aborted) {
      const next = pressed
      running = ''
      pressed = undefined
      set(opening, '')
      if (next) void open(...next)
    }
  }
}

async function loadMore(project: PrProject, key: PrListKey, limit: number) {
  const wanted = setNow()
  const sort = sortNow()
  if (key !== keyNow() || !project.next || read(more) || read(busy) || !visible) return
  const signal = request?.signal
  if (!signal || signal.aborted) return
  const { account, list } = read(state)
  const page = list[key]
  if (!page) return
  set(more, project.key)
  set(moreError, null)
  try {
    const result = await plugin.request('prs.more', { account, filters: wanted, ...(sort !== 'updated-desc' && { sort }), key: project.key, after: project.next }, { signal, timeoutMs: 120000 })
    const current = read(state)
    const latest = current.list[key]
    if (signal.aborted || account !== current.account || page !== latest) return
    if (!result.ok && accountFailure(result.error)) fail(result.error)
    else if (!result.ok) set(moreError, { id: `${key}:${project.key}`, message: result.error })
    else {
      const next = result.value
      const known = new Set(project.rows.map(pr => pr.number))
      const rows = [...project.rows, ...next.rows.filter(pr => !known.has(pr.number))]
      const offset = Math.max(0, Math.ceil(project.rows.length / limit) - 1) * limit
      if (rows.length > offset + limit) saveView({ ...read(view), offsets: { ...read(view).offsets, [`${key}:${project.key}`]: offset + limit } })
      set(state, { ...current, list: { ...current.list, [key]: {
        ...latest, projects: latest.projects.map(p => p.key === project.key ? { ...p, count: next.count, next: next.next, rows } : p)
      } } })
    }
  } catch (e) {
    if (!signal.aborted) set(moreError, { id: `${key}:${project.key}`, message: String(e) })
  } finally {
    set(more, '')
  }
}

const labelColors = ['d73a49', 'e36b25', 'fbca04', '2da44e', 'a2eeef', '0969da', '5319e7', 'db65ad', '808080']
function labelDot(color: string) {
  const rgb = Number.parseInt(color, 16)
  const distance = (hex: string) => {
    const dot = Number.parseInt(hex, 16)
    return [16, 8, 0].reduce((sum, shift) => sum + (((rgb >> shift) & 255) - ((dot >> shift) & 255)) ** 2, 0)
  }
  return labelColors.reduce((best, next) => distance(next) < distance(best) ? next : best)
}

function glyph(name: string, alt: string, size: number) {
  return <Box width={size} height={size} shrink={false}>
    <Image src={`editor/pr-row/${name}.png`} alt={alt} size="xs" />
  </Box>
}

function rowLayout(icon: OrcaNode, title: OrcaNode, labels: OrcaNode, author: OrcaNode, status: OrcaNode, marks: OrcaNode) {
  return <Row gap="xs" align="start">
    {icon}
    <Box grow>
      <Stack gap="xs">
        {title}
        {labels && <Row gap="xs" wrap>{labels}</Row>}
        <Row gap="xs" wrap>{author}</Row>
        {(status || marks) && <Row gap="xs" justify="between" align="end">
          <Box direction="row" gap="xs" wrap grow>{status}</Box>
          {marks && <Box direction="row" gap="xs" shrink={false}>{marks}</Box>}
        </Row>}
      </Stack>
    </Box>
  </Row>
}

function labelChip(dot: OrcaNode, label: OrcaNode, key?: number) {
  return <Box key={key} direction="row" gap="xs" paddingX="xs" maxWidth="100%" radius="full" border>
    {dot}{label}
  </Box>
}

function bar(width: number | `${number}%`, height = 12, radius: 'sm' | 'full' = 'sm') {
  return <Box width={width} height={height} background="muted" radius={radius} shrink={false} />
}

/** The labels for a sentence: the first three, then how many more. Long names are cut: Orca's tooltip does not wrap. */
const someLabels = (names: string[]) => names.slice(0, 3).map(name => {
  const letters = Array.from(name)
  return letters.length > 16 ? `${letters.slice(0, 15).join('')}…` : name
}).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '')

function placeholderRow(j: number, tall: boolean, key: string | number = j) {
  return <ListItem key={key}>
    {rowLayout(bar(16, 16, 'full'), <Box gap="xs">{bar(j ? '68%' : '86%', 16)}{tall && bar('55%', 16)}</Box>,
      <>{labelChip(bar(8, 8, 'full'), bar(j ? 40 : 28))}{labelChip(bar(8, 8, 'full'), bar(48))}</>,
      bar(j ? 126 : 148), <Box gap="xs">{bar(j ? 86 : 104)}{tall && bar(74)}</Box>,
      <>{bar(12, 12, 'full')}{bar(12)}{bar(8)}</>)}
  </ListItem>
}

function placeholder(all: boolean) {
  const heading = (i: number) => <Box key={i} height={38} justify="center" width={i % 2 ? 128 : 96} paddingX="sm">
    {i === 0 ? <Skeleton lines={1} label={t('prs.loading')} /> : bar('100%')}
  </Box>
  return <Stack gap="xs">
    {all ? Array.from({ length: 12 }, (_, i) => heading(i)) : [0, 1].map(i => <Box key={i} gap="xs">
      {heading(i)}
      <List>{[0, 1].map(j => placeholderRow(j, !i || !j))}</List>
    </Box>)}
  </Stack>
}

function rowDetails(pr: SidebarPr, message: string, failed: boolean, labelCount: number) {
  const theme = env.theme.colorScheme
  const state = pr.state ?? (pr.review === 'draft' ? 'draft' : 'open')
  const author = pr.author
  const time = '\u0000'
  const at = pr.state ? pr.ended : pr.created
  const opened = pr.state
    ? [author, at !== undefined && t(pr.state === 'merged' ? 'prs.mergedAt' : 'prs.closedAt', { time })].filter(Boolean).join(' · ')
    : pr.created === undefined
    ? author ? t('prs.openedBy', { author }) : ''
    : t(author ? 'prs.openedByAt' : 'prs.openedAt', { author, time })
  const [before, after] = opened.split(time)
  const [updateBefore, updateAfter] = t('prs.updatedAt', { time }).split(time)
  const review = pr.review ? t(`prs.${pr.review}`) : ''
  const commits = pr.newCommits ? t('prs.commits') : ''
  const status = [review, commits].filter(Boolean).join(' · ')
  const labels = pr.labels?.slice(0, labelCount)
  const moreLabels = (pr.moreLabels ?? 0) + (pr.labels?.length ?? 0) - (labels?.length ?? 0)

  return rowLayout(
    glyph(`${state}-${theme}`, state === 'draft' && !message ? '' : t(`prs.${state}`), 16),
    <Text weight="semibold">{pr.title}</Text>,
    (!!labels?.length || !!moreLabels) && <>
      {labels?.map(({ name, color }, i) => labelChip(glyph(labelDot(color), '', 8), <Text size="xs" truncate>{name}</Text>, i))}
      {!!moreLabels && <Text size="xs" muted>{`+${moreLabels.toLocaleString(env.locale)}`}</Text>}
    </>,
    <>
      <Text size="xs" muted>{`#${pr.number}`}{opened && ' · '}{before?.trimEnd()}</Text>
      {at !== undefined && <Text size="xs" muted truncate><RelativeTime at={at} muted />{after}</Text>}
    </>,
    message ? <Text size="xs" tone={failed ? 'warning' : 'neutral'} muted={!failed} truncate>{message}</Text> :
      (!pr.state && (status || pr.updated !== undefined)) && <>
        {status && <Text size="xs" muted truncate>{status + (pr.updated === undefined ? '' : ' ·')}</Text>}
        {pr.updated !== undefined && <Text size="xs" muted truncate>{updateBefore}<RelativeTime at={pr.updated} muted />{updateAfter}</Text>}
      </>,
    (!!pr.checks || !!pr.comments) && <>
      {pr.checks && glyph(`${pr.checks}-${theme}`, t(`prs.${pr.checks}`), 12)}
      {!!pr.comments && glyph(`comments-${theme}`, t('prs.comments'), 12)}
      {!!pr.comments && <Text size="xs" muted>{pr.comments.toLocaleString(env.locale)}</Text>}
    </>
  )
}

type GroupPage = { project: PrProject; rows: SidebarPr[]; visibleRows: SidebarPr[] | null; offset: number }

function group({ project, rows, visibleRows, offset }: GroupPage, key: PrListKey, current: string | null, limit: number, labelCounts: number[], reloading: boolean) {
  const id = `${key}:${project.key}`
  const move = (to: number) => saveView({ ...read(view), offsets: { ...read(view).offsets, [id]: to } })
  const moreRows = offset + limit < rows.length
  const failure = read(openError)
  const failedPr = rows.find(pr => failure?.id === `${project.key}#${pr.number}`)
  return <Stack key={project.key} gap="sm">
    <Row justify="between">
      <Row>
        {/* The rows are beside it to keep the full width. The Box lets a long name shrink, and its height leaves out the
            8px that Orca adds below an open title. */}
        <Box height={36}>
          <Collapsible title={project.name} open={visibleRows !== null} onChange={next => saveFolds({ ...read(folded), [project.key]: !next })} />
        </Box>
        <Badge>{project.loading ? '…' : project.count.toLocaleString(env.locale)}</Badge>
      </Row>
      {/* Always drawn: a components panel cannot show it on hover only. */}
      <IconButton icon="close" size="xs" variant="ghost" label={t('prs.hideRepo', { repo: project.key })} onPress={() => hide(project)} />
    </Row>
    {visibleRows && (project.loading ? <List label={t('prs.loading')}>{placeholderRow(0, true)}</List> : <Stack gap="xs">
      {failedPr && <Callout tone="warning" title={`${t('prs.openFailed')} #${failedPr.number}`}>{text(failure?.message)}</Callout>}
      <List label={reloading ? t('prs.loading') : project.name}>{visibleRows.map((pr, i) => {
        const id = `${project.key}#${pr.number}`
        // The same list item can keep the browser's scroll anchor through the refresh.
        if (reloading) return placeholderRow(i % 2, i === 0, id)
        const isOpening = read(opening) === id
        const reason = failure?.id === id ? text(failure.message) : ''
        // Not disabled while one opens: that would drop the keyboard focus. open() keeps the last press for later.
        return <ListItem key={id} current={id === current} onPress={() => open(project, pr)}>
          {rowDetails(pr, reason || (isOpening ? t('prs.opening') : ''), !!reason, labelCounts[i]!)}
        </ListItem>
      })}</List>
      {(!!offset || moreRows || project.next) && <Row gap="xs" wrap>
        {!!offset && <Button size="sm" variant="ghost" onPress={() => move(Math.max(0, offset - limit))}>{t('prs.previous')}</Button>}
        {moreRows && <Button size="sm" variant="ghost" onPress={() => move(offset + limit)}>{t('prs.next')}</Button>}
        {!moreRows && project.next && <Button size="sm" variant="ghost" onPress={() => loadMore(project, key, limit)}>{t(read(more) === project.key || refreshing() ? 'prs.loading' : 'prs.more')}</Button>}
      </Row>}
      {read(moreError)?.id === id && <Callout tone="danger">{text(read(moreError)?.message)}</Callout>}
    </Stack>)}
  </Stack>
}

function hiddenList() {
  const repos = hidden.value()
  if (!repos?.length) return null
  const open = read(hiddenOpen)
  const title = t('prs.hiddenRepos', { count: repos.length.toLocaleString(env.locale) })
  return <Stack gap="xs">
    <Separator />
    <Collapsible title={title} open={open} onChange={next => set(hiddenOpen, next)}>
      {open && <List label={title}>{repos.map(({ key, name }) => <ListItem key={key}>
        <Row justify="between">
          <Text truncate>{repos.some(repo => repo.key !== key && repo.name === name) ? key : name}</Text>
          <Button size="xs" variant="ghost" tooltip={t('prs.showRepo', { repo: key })}
            onPress={() => editHidden(repos => repos.filter(repo => repo.key !== key))}>{t('prs.show')}</Button>
        </Row>
      </ListItem>)}</List>}
    </Collapsible>
  </Stack>
}

const BUILT_IN = { requested: 'prs.requested', mine: 'prs.mine', unapproved: 'prs.unapproved', wip: 'prs.wip' } as const
const nameOf = ({ id, name }: PrFilter) => name ?? (id in BUILT_IN ? t(BUILT_IN[id as keyof typeof BUILT_IN]) : '')
function hintOf({ id, terms, description }: PrFilter) {
  if (description) return description
  const [first] = terms
  if (id === 'wip' && terms.length === 1 && first!.field === 'label' && first!.not) return t('prs.wipHint', { labels: someLabels(first!.values) })
  // A built-in filter that asks for something else by now has no words of its own.
  const same = atFirst().some(filter => filter.id === id && JSON.stringify(filter.terms) === JSON.stringify(terms))
  if (same) return t(id === 'mine' ? 'prs.mineHint' : id === 'requested' ? 'prs.requestedHint' : 'prs.unapprovedHint')
  const all = Array.from(terms.map(conditionOf).join(' · '))
  return all.length > MOST.description ? `${all.slice(0, MOST.description - 1).join('')}…` : all.join('')
}

const PEOPLE = { 'review-requested': 'prs.condAskedOf', author: 'prs.condBy', 'reviewed-by': 'prs.condReviewedBy', commenter: 'prs.condCommenter', mentions: 'prs.condMentions', assignee: 'prs.condAssignee' } as const
/** What a condition really asks GitHub for, in words. */
function conditionOf({ field, not, values }: PrTerm): string {
  if (field === 'label') return t(not ? 'prs.condNoLabel' : 'prs.condLabel', { labels: values.join(', ') })
  if (field === 'review') {
    const states = values.map(value => t(value === 'approved' ? 'prs.approved' : value === 'required' ? 'prs.required' : value === 'none' ? 'prs.condNone' : 'prs.changes')).join(', ')
    return t(not ? 'prs.condNoReview' : 'prs.condReview', { states })
  }
  if (field === 'draft') return t((values[0] === 'true') === !not ? 'prs.condDraft' : 'prs.condNoDraft')
  if (values.join() === '@me' && field === 'author') return t(not ? 'prs.condOthers' : 'prs.condMine')
  if (values.join() === '@me' && field === 'review-requested') return t(not ? 'prs.condNotRequested' : 'prs.condRequested')
  if (field === 'state') {
    const states = values.map(value => t(value === 'open' ? 'prs.open' : value === 'merged' ? 'prs.merged' :
      value === 'unmerged' ? 'prs.unmerged' : 'prs.closed')).join(' / ')
    return not ? t('prs.condNot', { condition: states }) : states
  }
  if (field === 'created' || field === 'updated' || field === 'merged' || field === 'closed') {
    const [side, n, unit] = values[0]!.split(' ')
    const time = new Intl.NumberFormat(env.locale, { style: 'unit', unit: unit === 'days' ? 'day' : 'hour', unitDisplay: 'long' }).format(Number(n))
    if (field === 'merged' || field === 'closed') return t(field === 'merged'
      ? side === 'older' ? 'prs.condMergedBefore' : 'prs.condMergedWithin'
      : side === 'older' ? 'prs.condClosedBefore' : 'prs.condClosedWithin', { time })
    return t(field === 'created' ? side === 'older' ? 'prs.condOpenedBefore' : 'prs.condOpenedWithin' : side === 'older' ? 'prs.condUpdatedBefore' : 'prs.condUpdatedWithin', { time })
  }
  if (field === 'comments') return t(values[0]!.startsWith('>') ? 'prs.condCommentsMin' : 'prs.condCommentsMax', { count: Number(values[0]!.slice(2)).toLocaleString(env.locale) })
  const condition = field === 'status' ? values.map(value => t(value === 'success' ? 'prs.passed' : value === 'failure' ? 'prs.failed' : 'prs.condPending')).join(' / ')
    : field === 'title' ? t('prs.condTitle', { words: values.join(', ') })
    : field === 'base' ? t('prs.condBase', { branches: values.join(', ') })
    : t(PEOPLE[field], { people: values.map(value => value === '@me' ? t('prs.me') : value).join(', ') })
  return not ? t('prs.condNot', { condition }) : condition
}

/** What a change did to the filters, a line for each. */
function changesIn(before: PrFilter[], after: PrFilter[]) {
  const was = new Map(before.map(filter => [filter.id, filter]))
  const lines = after.flatMap(filter => {
    const old = was.get(filter.id)
    const name = nameOf(filter)
    const description = hintOf(filter)
    if (!old) return t(filter.on && filter.kept ? 'prs.added' : 'prs.addedOnly', { name, description })
    const asks = ({ group, terms }: PrFilter) => JSON.stringify([group, terms])
    return [
      nameOf(old) !== name && t('prs.renamed', { old: nameOf(old), name }),
      (asks(old) !== asks(filter) || hintOf(old) !== description) && t('prs.changed', { name, description }),
      old.on !== filter.on && t(filter.on ? 'prs.turnedOn' : 'prs.turnedOff', { name }),
      old.kept !== filter.kept && t(filter.kept ? 'prs.nowKept' : 'prs.nowUnkept', { name })
    ].filter(text => text !== false)
  })
  const gone = before.filter(filter => !after.some(({ id }) => id === filter.id))
  const order = (all: PrFilter[], other: PrFilter[]) => all.filter(({ id }) => other.some(filter => filter.id === id)).map(({ id }) => id).join()
  return [...lines, ...gone.map(filter => t('prs.deleted', { name: nameOf(filter) })), ...(order(before, after) !== order(after, before) ? [t('prs.reordered')] : [])]
}

const total = (page: PrSnapshot) => page.projects.reduce((n, project) => n + project.count, 0)
/** How many PRs a filter of the first group has by itself: from its own list when that is the newest to say so. */
function countOf(filter: PrFilter, value: PrRead) {
  const key = sortedListKey(searchOf({ show: [filter.terms], narrow: setNow().narrow }), sortNow())
  const page = value.list[key]
  const { at, of } = read(counts)
  if (page?.at && !page.more && !read(view).groups[key] && !loading(page) && (key === keyNow() || page.at > at)) return total(page).toLocaleString(env.locale)
  return of[termsOf(filter)]?.toLocaleString(env.locale) ?? (read(counting) ? '…' : '')
}

/** A name cut to fit a button in the narrowest sidebar, as a Button does not cut its text. A Korean, Japanese or Chinese letter takes the room of two. */
function shortName(name: string, limit = 24) {
  const letters = Array.from(name)
  let width = 0
  const end = letters.findIndex(letter => (width += letter > '\u2e7f' ? 2 : 1) > limit)
  return end < 0 ? name : `${letters.slice(0, end - 1).join('').trimEnd()}…`
}

/** The filters at hand, and the button that opens the list of all. */
function filterButtons(value: PrRead, showSort: boolean) {
  const all = filters.value()
  const kept = (group: PrFilter['group']) => all?.filter(filter => filter.kept && filter.group === group).map(filter => {
    const name = nameOf(filter)
    const short = shortName(name)
    return <Button key={filter.id} size="xs" variant={filter.on ? 'solid' : 'outline'} tone="accent" icon={filter.on ? 'check' : undefined}
      tooltip={`${short === name ? '' : `${name} · `}${t(filter.on ? 'prs.filterOn' : 'prs.filterOff')} · ${hintOf(filter)}`} onPress={() => changeFilter(filter.id, { on: !filter.on })}>
      {group === 'show' ? `${short} ${countOf(filter, value)}`.trimEnd() : short}
    </Button>
  })
  const { selected, made } = ordersNow()
  const choices = [...SORTS.map(value => ({ value, label: t(`prs.sort.${value}`) })),
    ...made.map(({ id, name }) => ({ value: id, label: name }))]
  const current = choices.find(choice => choice.value === selected) ?? choices[0]!
  const open = showSort && read(choosingSort)
  const anchor = read(sortAnchor)
  const triggerKey = anchor?.value === current.value ? anchor.key : current.value
  return <Row gap="xs" wrap>
    {!all && <>{bar(136, 24)}{bar(56, 24)}{bar(144, 24)}</>}
    {kept('show')}
    {kept('narrow')}
    {all && <IconButton icon="filter" size="xs" variant={read(choosing) ? 'solid' : 'ghost'} label={t('prs.filters')} onPress={() => {
      set(choosingSort, false)
      setFiltersOpen(!read(choosing))
    }} />}
    {/* Orca prefixes array positions to keys. The activated choice and trigger share one array. */}
    {[
      showSort && <Box key={triggerKey} direction="row" grow justify="end">
        <Box key="choice" direction="row">
          <Button key="pick" size="xs" variant="ghost" icon={open ? 'collapse' : 'expand'}
            tooltip={`${t('prs.sort')} · ${current.label}`} onPress={() => {
              setFiltersOpen(false)
              set(choosingSort, !read(choosingSort))
            }}>{shortName(current.label)}</Button>
        </Box>
      </Box>,
      ...(open ? choices.map(({ value, label }) => {
        const active = value === current.value
        const key = value === triggerKey ? 'active-sort' : value
        return <Box key={key} width="100%" direction="row" justify="end">
          <Box key="choice" width={200} maxWidth="100%" direction="row">
            {!active && <Box key="mark" width={14} shrink={false} />}
            <Button key="pick" size="xs" variant="ghost" icon={active ? 'check' : undefined}
              tooltip={label} onPress={() => {
                if (!active) editOrders(saved => validSort(value) || saved.made.some(({ id }) => id === value) ? { ...saved, selected: value } : saved)
                set(sortAnchor, { value, key })
                set(choosingSort, false)
              }}>{validSort(value) ? label : shortName(label, 28)}</Button>
          </Box>
        </Box>
      }) : [])
    ]}
  </Row>
}

function filterForm(filter: PrFilter, typed: { name?: string; description?: string }) {
  const { name: _, description: __, ...plain } = filter
  const name = typed.name ?? nameOf(filter)
  return <Stack gap="xs">
    <Text size="xs" muted>{t('prs.editing', { name: nameOf(filter) })}</Text>
    <Box gap="sm" padding="sm" border radius="md" background="card">
      <Input label={t('prs.name')} value={name} maxLength={MOST.name} invalid={!wordsOf({ name }).name} onChange={name => set(editing, { ...read(editing)!, name })} onSubmit={saveWords} />
      <Input label={t('prs.description')} value={typed.description ?? hintOf(filter)} maxLength={MOST.description} placeholder={hintOf(plain)}
        onChange={description => set(editing, { ...read(editing)!, description })} onSubmit={saveWords} />
      <Stack gap="xs">
        <Text size="xs" muted>{t('prs.condition')}</Text>
        {filter.terms.map((term, i) => <Text key={i} size="sm">{conditionOf(term)}</Text>)}
      </Stack>
      <Row justify="between" wrap>
        <Row gap="xs">
          <Button size="sm" variant="solid" tone="accent" disabled={!wordsOf({ name }).name} onPress={saveWords}>{t('gh.save')}</Button>
          <Button size="sm" variant="outline" onPress={() => set(editing, null)}>{t('action.cancel')}</Button>
        </Row>
        <Button size="sm" variant="outline" tone="danger" onPress={() => deleteFilter(filter)}>{t('prs.deleteFilter')}</Button>
      </Row>
    </Box>
  </Stack>
}

function filterList(value: PrRead) {
  const all = filters.value() ?? []
  const typed = read(editing)
  // Gone once another window deleted it.
  const edited = typed && all.find(({ id }) => id === typed.id)
  if (edited) return filterForm(edited, typed)
  const made = ordersNow().made
  const editedOrder = typed && made.find(({ id }) => id === typed.id)
  if (editedOrder) {
    const name = typed.name ?? editedOrder.name
    const clean = wordsOf({ name }).name
    const invalid = !clean || !!orderIssue(ordersNow(), { ...editedOrder, name: clean })
    const save = () => { if (!invalid) editMadeOrder(editedOrder.id, clean) }
    return <Stack gap="xs">
      <Text size="xs" muted>{t('prs.editing', { name: editedOrder.name })}</Text>
      <Box gap="sm" padding="sm" border radius="md" background="card">
        <Input label={t('prs.name')} value={name} maxLength={MOST.name} invalid={invalid}
          onChange={name => set(editing, { id: editedOrder.id, name })} onSubmit={save} />
        <Text size="sm">{t(`prs.sort.${editedOrder.sort}`)}</Text>
        <Row gap="xs" wrap>
          <Button size="sm" variant="solid" tone="accent" disabled={invalid} onPress={save}>{t('gh.save')}</Button>
          <Button size="sm" variant="outline" onPress={() => set(editing, null)}>{t('action.cancel')}</Button>
          <Button size="sm" variant="outline" tone="danger" onPress={() => editMadeOrder(editedOrder.id)}>{t('prs.deleteSort')}</Button>
        </Row>
      </Box>
      {askBox(value)}
    </Stack>
  }
  const group = (which: PrFilter['group'], title: string) => {
    const rows = all.filter(filter => filter.group === which)
    return !!rows.length && <Stack gap="xs">
      <Text size="xs" muted>{title}</Text>
      {rows.map(filter => <Row key={filter.id} justify="between">
        <Box grow><Checkbox label={nameOf(filter)} checked={filter.on} onChange={on => changeFilter(filter.id, { on })} /></Box>
        <Box direction="row" gap="xs" shrink={false}>
          {which === 'show' && <Text size="xs" muted>{countOf(filter, value)}</Text>}
          <IconButton icon="star" size="xs" variant={filter.kept ? 'solid' : 'ghost'} label={t(filter.kept ? 'prs.unkeep' : 'prs.keep', { name: nameOf(filter) })}
            onPress={() => changeFilter(filter.id, { kept: !filter.kept })} />
          <IconButton icon="edit" size="xs" variant="ghost" label={t('prs.edit', { name: nameOf(filter) })}
            onPress={() => set(editing, { id: filter.id })} />
        </Box>
      </Row>)}
    </Stack>
  }
  return <Stack gap="sm">
    {group('show', t(showsAll(all) ? 'prs.showNone' : 'prs.showAny'))}
    {group('narrow', t('prs.narrow'))}
    {!all.length && <Text size="xs" muted>{t('prs.noFilters')}</Text>}
    {!!made.length && <Stack gap="xs">
      <Text size="xs" muted>{t('prs.sort')}</Text>
      {made.map(order => <Row key={order.id} justify="between">
        <Text size="sm" truncate>{order.name}</Text>
        <IconButton icon="edit" size="xs" variant="ghost" label={t('prs.edit', { name: order.name })}
          onPress={() => set(editing, { id: order.id })} />
      </Row>)}
    </Stack>}
    {askBox(value)}
  </Stack>
}

/** The box that changes filters in words, and below it what the last change did. */
function askBox(value: PrRead) {
  const asked = read(asking)
  const last = read(undoable)
  const running = !!asked && !asked.problem
  const key = keyNow()
  const page = value.list[key]
  // Said only while these filters are the ones that work.
  const left = last?.text && changesIn(last.before, last.after).length > 0 &&
    key === sortedListKey(searchOf(setOf(last.after)), sortNow()) && (page?.at && !loading(page) ? `${total(page).toLocaleString(env.locale)}${page.more ? '+' : ''}` : read(busy) && '…')
  // GitHub finds nothing for a label or branch that does not exist, and does not say so.
  const names = left !== '0' ? [] : last!.after.filter(filter => filter.on && !last!.before.some(({ id, terms }) => id === filter.id && JSON.stringify(terms) === JSON.stringify(filter.terms)))
    .flatMap(({ terms }) => terms).flatMap(({ field, not, values }) => !not && (field === 'label' || field === 'base') ? values : [])
  return <>
    <Row gap="xs">
      <Box grow><Input label={t('prs.ask')} labelHidden placeholder={read(askHint) || t('prs.askShort')} value={read(wish)} maxLength={MOST_ASKED} onChange={text => {
        set(wish, text)
        if (text) stopAskHints()
      }} onSubmit={ask} /></Box>
      <Button size="sm" variant="outline" disabled={!running && !read(wish).trim()} onPress={running ? () => { filterQuestion?.abort(); set(asking, null) } : ask}>{t(running ? 'action.cancel' : 'agent.send')}</Button>
    </Row>
    {asked && <Stack gap="xs">
      <Text size="xs" muted>{asked.text}</Text>
      {asked.problem ? <Text size="sm">{text(asked.problem)}</Text> : <Spinner label={t(asked.quiet ? 'live.takingLonger' : 'prs.asking')} />}
    </Stack>}
    {last && <Stack gap="xs">
      {last.text && <Text size="xs" muted>{last.text}</Text>}
      {changesIn(last.before, last.after).map((line, i) => <Text key={i} size="sm">{line}</Text>)}
      {last.order && <Text size="sm">{last.order.line}</Text>}
      {!!names.length && <Text size="sm">{t('prs.checkNames', { names: names.join(', ') })}</Text>}
      <Row gap="xs" wrap>
        {left && <Text size="sm">{t('prs.left', { count: left })}</Text>}
        <Button size="xs" variant="ghost" onPress={undo}>{t('keys.undo')}</Button>
      </Row>
    </Stack>}
  </>
}

function searchContent(value: PrRead, query: string) {
  const account = value.account
  const input = searchInput(query)
  const saved = read(found)
  const matching = saved?.account === account && saved.query === query
  const pending = read(searchPending) || (!matching && !read(searchError) && (!!account || read(busy)))
  const hiddenKeys = new Set((hidden.value() ?? []).map(p => p.key))
  const recent = [read(order).focused, ...read(order).recent]
  const rank = (key: string) => recent.indexOf(key) + 1 || recent.length + 1
  const loaded = Object.values(value.list).flatMap(page => page?.projects ?? [])
  const immediate = combineHits([], localHits(loaded.filter(project => !hiddenKeys.has(project.key)), query)).sort((a, b) => rank(a.key) - rank(b.key))
  const answer = matching ? saved.result : undefined
  const verified = read(searchKeys)
  const inScope = (pr: PrSearchHit) => !verified || verified.includes(pr.key)
  const remote = new Map([...(answer?.open.rows ?? []), ...(answer?.closed.rows ?? []), ...(answer?.exact ?? [])]
    .filter(inScope).map(pr => [hitId(pr), pr]))
  const local = immediate.filter(pr => verified?.includes(pr.key) &&
    (!remote.has(hitId(pr)) || remote.get(hitId(pr))?.state === pr.state))
  const loadedById = new Map(local.map(pr => [hitId(pr), pr]))
  const withDetails = (rows: PrSearchHit[]) => rows.map(pr => {
    const loaded = loadedById.get(hitId(pr))
    return loaded?.updated !== undefined && loaded.updated === pr.updated ? { ...loaded, ...pr } : pr
  })
  const exact = combineHits(withDetails((answer?.exact ?? []).filter(pr => remote.get(hitId(pr)) === pr)), local.filter(pr => pr.number === input.number))
  const exactIds = new Set(exact.map(hitId))
  const other = (section: 'open' | 'closed') => combineHits(withDetails((answer?.[section].rows ?? []).filter(pr => remote.get(hitId(pr)) === pr)), local.filter(pr => !!pr.state === (section === 'closed')))
    .filter(pr => !exactIds.has(hitId(pr)) && !hiddenKeys.has(pr.key))
  const openingId = read(opening)
  const failure = read(openError)
  const rows = (hits: PrSearchHit[], label: string) => <List label={label}>{hits.map(pr => {
    const id = `${pr.key}#${pr.number}`
    const reason = failure?.id === id ? text(failure.message) : answer?.failed.some(p => p.key === pr.key) ? t('prs.unreadable') : ''
    return <ListItem key={id} current={id === value.current} onPress={() => open(pr, pr, input.key === pr.key ? true : undefined)}>
      {rowDetails(pr, reason || (openingId === id ? t('prs.opening') : ''), !!reason, 2)}
    </ListItem>
  })}</List>
  const groups = (hits: PrSearchHit[], section: 'exact' | 'open' | 'closed') => {
    const size = section === 'open' ? 50 : section === 'closed' ? 40 : 25
    const offset = Math.min(read(searchOffsets)[section], Math.max(0, Math.ceil(hits.length / size) - 1) * size)
    const move = (to: number) => set(searchOffsets, { ...read(searchOffsets), [section]: to })
    const after = section !== 'exact' && answer?.[section].next
    const moreLabel = t(section === 'closed' ? 'prs.moreClosed' : 'prs.moreOpen')
    const runs: PrSearchHit[][] = []
    for (const hit of hits.slice(offset, offset + size)) {
      const last = runs.at(-1)
      if (last && last[0]?.key === hit.key) last.push(hit)
      else runs.push([hit])
    }
    return <>
      {runs.map((batch, i) => <Stack key={`${section}:${i}:${batch[0]!.key}`} gap="xs">
        <Row justify="between"><Text muted truncate>{batch[0]!.project}</Text>
          {section !== 'exact' && <Badge>{batch.length.toLocaleString(env.locale)}</Badge>}
        </Row>
        {rows(batch, batch[0]!.project)}
      </Stack>)}
      {(!!offset || hits.length > offset + size || after) && <Row gap="xs" wrap>
        {!!offset && <Button size="sm" variant="ghost" onPress={() => move(offset - size)}>{t(section === 'closed' ? 'prs.previousClosed' : section === 'open' ? 'prs.previousOpen' : 'prs.previous')}</Button>}
        {hits.length > offset + size && <Button size="sm" variant="ghost" onPress={() => move(offset + size)}>{t(section === 'closed' ? 'prs.nextClosed' : section === 'open' ? 'prs.nextOpen' : 'prs.next')}</Button>}
        {after && <Button size="sm" variant="ghost" onPress={() => {
          if (pending || query !== read(view).search.trim()) return
          set(searchError, '')
          set(searchPending, true)
          requestSearch({ account, query, page: { section, after } }, 0)
        }}>{moreLabel}</Button>}
      </Row>}
    </>
  }
  const openHits = other('open')
  const closedHits = other('closed')
  const error = read(searchError)
  return <Stack gap="sm">
    {!!exact.length && groups(exact.filter(pr => pr.key === input.key || !hiddenKeys.has(pr.key)), 'exact')}
    {groups(openHits, 'open')}
    {!!(closedHits.length || answer?.closed.count || answer?.closed.next) && <Stack gap="xs">
      <Row justify="between"><Text muted>{t('prs.closedHeading')}</Text><Badge>{Math.max(closedHits.length, answer?.closed.count ?? 0).toLocaleString(env.locale)}</Badge></Row>
      {groups(closedHits, 'closed')}
    </Stack>}
    {pending && <Row><Spinner label={t('prs.searching')} /></Row>}
    {matching && !pending && !exact.length && !openHits.length && !closedHits.length && !error &&
      !answer?.truncated && !answer?.failed.length && !answer?.missing?.length && <EmptyState title={t('prs.noMatch')} />}
    {error && <Callout tone="warning" title={t('prs.searchFailed')}>{text(error)}</Callout>}
    {!!answer?.failed.length && <Callout tone="warning" title={t('prs.partial')}>
      {answer.failed.slice(0, 8).map(project => <Text key={project.key} size="sm" truncate>{project.name}</Text>)}
    </Callout>}
    {answer?.missing?.map(({ section, projects }, i) => <Callout key={i} tone="warning"
      title={t(section === 'open' ? 'prs.openMissing' : 'prs.closedMissing')}>
      {projects.map(p => p.name).join(', ')}
    </Callout>)}
    {answer?.limited && <Callout tone="warning">{t('prs.resultLimit')}</Callout>}
    {answer?.truncated && <Callout tone="warning">{t('prs.truncated')}</Callout>}
  </Stack>
}

function content(key: PrListKey, value: PrRead, all: boolean, reloading: boolean) {
  const page = value.list[key]
  if (!page) return read(error) ? null : placeholder(all)
  const limit = Math.max(1, Math.min(PAGE, Math.floor(80 / page.projects.length)))
  const fold = read(folded)
  const { groups: pages, offsets: offsetsByGroup } = read(view)
  const groupOffset = pages[key] ?? 0
  const moveGroups = (offset: number) => { if (key === keyNow()) void refresh(true, offset) }
  const { focused, recent } = read(order)
  const top = [focused, ...recent]
  const rank = ({ key }: PrProject) => top.indexOf(key) + 1 || top.length + 1
  const projects = [...page.projects].sort((a, b) => rank(a) - rank(b))
  // Reserve up to four labels for each visible row before allocating extras in display order.
  // Orca refuses a panel over 5,000 nodes: a label takes five, a row of the open hidden list six.
  let remainingLabels = 320 - (read(choosing) ? (filters.value()?.length ?? 0) * 2 : 0) - (read(hiddenOpen) ? Math.ceil((hidden.value()?.length ?? 0) * 6 / 5) : 0)
  const reserve = Math.floor(remainingLabels / 80)
  const groups = projects.flatMap((project): GroupPage[] => {
    const rows = project.rows
    if (!rows.length && !(project.count || (project.loading && read(busy)) || read(held).includes(project.key))) return []
    const expanded = !(fold[project.key] ?? all)
    const offset = Math.min(offsetsByGroup[`${key}:${project.key}`] ?? 0, Math.max(0, Math.ceil(rows.length / limit) - 1) * limit)
    const visibleRows = expanded ? rows.slice(offset, offset + limit) : null
    for (const row of visibleRows ?? []) remainingLabels -= Math.min(reserve, row.labels?.length ?? 0)
    return [{ project, rows, visibleRows, offset }]
  })
  if (reloading && !groups.some(group => group.visibleRows?.length)) return placeholder(all)
  const rendered = groups.map(page => {
    const labelCounts = (page.visibleRows ?? []).map(row => {
      const count = row.labels?.length ?? 0
      const reserved = Math.min(reserve, count)
      const extra = Math.min(count - reserved, remainingLabels)
      remainingLabels -= extra
      return reserved + extra
    })
    return group(page, key, value.current, limit, labelCounts, reloading)
  })
  const failed = page.projects.filter(project => project.error)
  const unread = loading(page)
  const allHidden = !page.projects.length && !groupOffset && !!hidden.value()?.length
  return <Stack gap="xs">
    {(groupOffset > 0 || page.more) && <Row gap="xs">
      {groupOffset > 0 && <Button size="sm" variant="ghost" onPress={() => moveGroups(groupOffset - 50)}>{t('prs.previous')}</Button>}
      {page.more && <Button size="sm" variant="ghost" onPress={() => moveGroups(groupOffset + 50)}>{t('prs.more')}</Button>}
    </Row>}
    {groups.length ? rendered : !!page.at && !unread && <EmptyState description={allHidden ? t('prs.allHiddenHint') : undefined}
      title={t(allHidden ? 'prs.allHidden' : searchOf(setNow()) ? 'prs.noneLeft' : 'prs.noAll')} />}
    {page.warning && <Callout tone="warning">{text(page.warning)}</Callout>}
    {!!failed.length && <Callout tone="warning" title={t('prs.partial')}>
      {failed.map(project => <Text key={project.key} size="sm">{project.name} · {text(project.error ?? '')}</Text>)}
    </Callout>}
  </Stack>
}

export default function Sidebar() {
  const shown = read(visibility)
  const transitioning = shown !== visible
  if (transitioning) {
    visible = shown
    if (!shown) {
      stopAskHints()
      request?.abort()
      requestSearch()
      wantedSearch = ''
      queueMicrotask(() => { set(manual, false); set(refreshRows, false); set(hiddenOpen, false); set(choosingSort, false); loadHiddenOrder() })
    }
    else queueMicrotask(() => { if (visible) void refresh() })
  }
  setLocale(env.locale)
  if (read(choosing)) queueMicrotask(() => {
    if (!read(visibility)) return
    if (hintAccount && hintAccount !== read(state).account) clearAskHints()
    void loadAskHints()
    syncAskHints()
  })
  const value = read(state)
  const { search, groups } = read(view)
  const query = search.trim()
  const displayed = read(displayedSearch)
  const target = JSON.stringify([query, value.account, hidden.value()])
  if (shown && target !== wantedSearch) queueMicrotask(() => { if (visible) syncSearch(read(view).search.trim(), read(state).account) })
  const list = keyNow()
  const kept = keptFor(list, value.list)
  const shownList = kept?.key ?? list
  const when = value.list[shownList]?.at || undefined
  const spinning = refreshing()
  const failure = read(error)
  return <Box gap="sm">
    <Row align="center" justify="between">
      <Heading level={2}>{t('prs.title')}</Heading>
      <Row gap="xs" align="center">
        {when && <RelativeTime at={when} muted />}
        <Box direction="row" justify="center" width={32} height={32} shrink={false}>
          {/* Clipped to nothing, not removed or disabled: either would drop the keyboard focus. */}
          <Box width={spinning ? 0 : 32} height={spinning ? 0 : 32} shrink={false} scroll={spinning ? 'both' : undefined}>
            <IconButton icon="refresh" variant="outline" label={t('prs.refresh')} onPress={() => { if (refreshing()) return
              if (query) syncSearch(query, value.account, true)
              return refresh(true, groups[list], true) }} />
          </Box>
          {spinning && <Spinner label={t('prs.loading')} labelHidden />}
        </Box>
      </Row>
    </Row>
    <Input label={t('prs.search')} labelHidden placeholder={t('prs.search')} type="search" maxLength={2_048} value={search} onChange={search => {
      if (search.trim()) set(choosingSort, false)
      editView({ search })
      syncSearch(search.trim(), read(state).account)
    }} onSubmit={() => {
      const submitted = read(view).search.trim()
      if (submitted && submitted !== read(displayedSearch)) syncSearch(submitted, read(state).account, true)
    }} />
    {filterButtons(value, !query)}
    {read(choosing) && filterList(value)}
    {shown && (query && displayed ? searchContent(value, displayed) : content(shownList, value, kept?.all ?? showsAll(filters.value()), !kept && read(refreshRows)))}
    {failure && <Callout tone="warning" title={when ? t('prs.refreshFailed') : undefined}>{text(failure)}</Callout>}
    {hiddenList()}
  </Box>
}
