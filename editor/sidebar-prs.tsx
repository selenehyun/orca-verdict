import { atom, Badge, Box, Button, Callout, Checkbox, Collapsible, EmptyState, env, Heading, IconButton, Image, Input, List, ListItem, on, plugin, read, RelativeTime, Row, Separator, set, settings, Skeleton, Spinner, Stack, storage, Tab, Tabs, Text, type Atom, type JsonValue, type OrcaNode, type PanelContext } from 'orca'
import { hiddenRepos, hidesLabels, IN_PROGRESS_SETTING, inProgressLabels, rehide, withoutMerged } from '../src/pr-labels'
import { codeOf, setLocale, t, text } from '../src/i18n'
import type { HiddenRepo, PrListKey, PrOrder, PrProject, PrRead, PrResult, PrSnapshot, PrTab, PrView, SidebarPr } from 'orca'

const tabs: PrTab[] = ['review', 'mine', 'all']
const lists: PrListKey[] = [...tabs, 'needsReview', 'reviewAll', 'needsReviewAll']
const view = atom<PrView>({ tab: 'review', search: '', offsets: {}, groups: {} })
// Not `persist: 'storage'`: Orca holds the panel's first draw until such an atom has loaded.
const folded = atom<Record<string, boolean>>({})
// Orca hands `persist: 'plugin'` values over with the message every first draw waits for anyway, so these copies of
// what was last saved cost no wait. Other windows' changes do not reach them: read them in setup() only.
const assignedOnly = savedCheckbox('prs.assignedOnly', atom<boolean | null>('prs.lastAssigned', null, { persist: 'plugin' }), true)
// Not `prs.inProgress`: 0.9.0 saved the opposite choice there, to see only these PRs.
const hideInProgress = savedCheckbox('prs.hideInProgress', atom<boolean | null>('prs.lastHideInProgress', null, { persist: 'plugin' }), true)
const lastHidden = atom<HiddenRepo[] | null>('prs.lastHidden', null, { persist: 'plugin' })
const hidden = savedChoice('prs.hidden', lastHidden, hiddenRepos, hiddenChanged)
const hiddenOpen = atom(false)
/** The labels of PRs being worked on. Null until known; without any, the checkbox is not offered. */
const labels = atom<string[] | null>('prs.lastLabels', null, { persist: 'plugin' })
const lastView = atom<Pick<PrView, 'tab' | 'search'> | null>('prs.lastView', null, { persist: 'plugin' })
const state = atom<PrRead>({ account: '', list: {}, current: null })
// Taken while the panel is hidden or when the workspace changes, never on a press or a refresh: rows must not move under the pointer.
const order = atom<PrOrder>({ focused: null, recent: [] })
const busy = atom(true)
/** The running refresh was asked for by the person. */
const manual = atom(false)
const error = atom('')
/** The row that opens last: the one being opened, or the one pressed meanwhile. */
const opening = atom('')
const openError = atom<{ id: string; message: string } | null>(null)
const more = atom('')
const moreError = atom<{ id: string; message: string } | null>(null)
/** Projects that turned out empty during this read keep their heading until it ends, so they leave the list in one move. */
const held = atom<string[]>([])
const PAGE = 20
const FRESH_MS = 5 * 60_000
const SAVED_WAIT_MS = 2000
let visibility: PanelContext['visible']
let panelSignal: AbortSignal
let visible = false
let labelsTurn = 0
let request: AbortController | undefined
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
let pressed: [PrProject, SidebarPr] | undefined
let recovery: Promise<void>
let viewEdits: Partial<PrView> | undefined
let foldEdits = 0

const refreshing = () => read(manual) && read(busy)
/** Not every project is in: still being read, or left so by a read that failed or was stopped. */
const loading = (page: PrSnapshot) => page.projects.some(p => p.loading)
function listOf(tab: PrTab): PrListKey {
  if (tab !== 'review') return tab
  const list = assignedOnly.value() === false ? 'needsReview' : 'review'
  return hideInProgress.value() === false ? `${list}All` : list
}

function showView(value: PrView) {
  set(view, value)
  const { tab, search } = value
  const last = read(lastView)
  if (last?.tab !== tab || last.search !== search) set(lastView, { tab, search })
}

function saveView(value: PrView) {
  showView(value)
  void plugin.request('prs.cache', { view: value }, { signal: panelSignal }).catch(() => {})
}

// A tab press or search before the saved view arrives wins over it.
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
  pressed = undefined
  set(opening, running)
  set(state, { account: '', list: {}, current: null })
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
  set(busy, false)
}

async function refresh(force = false, groupPage?: number) {
  if (!read(visibility)) return
  request?.abort()
  const signal = (request = new AbortController()).signal
  set(manual, force)
  set(held, [])
  set(busy, true)
  set(error, '')
  const revisionAtStart = reviewRevision
  try {
    await recovery
    if (signal.aborted) return
    const { tab, groups } = read(view)
    const selected = listOf(tab)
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
    const fresh = !force && !!page && !page.stale && Date.now() - page.at < FRESH_MS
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
    const parts = plugin.on('prs.part', part => {
      if (part.read !== id || signal.aborted) return
      const value = read(state)
      let page = value.list[selected]
      if (part.start) {
        if (!samePage()) page = undefined
        const known = new Map(page?.projects.map(p => [p.key, p]))
        const projects = withoutHidden(part.projects).map(p => known.get(p.key) ?? p)
        set(held, projects.filter(p => p.loading || p.count).map(p => p.key))
        page = { at: 0, warning: null, ...page, ...part.start, projects }
      } else if (page) {
        const arrived = new Map(part.projects.map(p => [p.key, p]))
        page = { ...page, projects: page.projects.map(p => arrived.get(p.key) ?? p) }
      }
      if (page) set(state, { ...value, list: { ...value.list, [selected]: page } })
    })
    const result = await plugin.request('prs.read', { tab: selected, account, offset, read: id, hidden: hidden.value() ?? [], missing: fresh }, { signal, timeoutMs: 120000 })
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
    set(state, { account, list: { ...previous.list, [selected]:
      revisionAtStart !== reviewRevision ? { ...next, stale: true } : next },
      current: currentRevision === revision ? result.value.current : previous.current })
    samePage()
  } catch (e) {
    if (!signal.aborted) set(error, String(e))
  } finally {
    if (!signal.aborted) {
      set(held, [])
      set(busy, false)
      if (revisionAtStart !== reviewRevision) void refresh()
    }
  }
}

export function setup(ctx: PanelContext) {
  visibility = ctx.visible
  panelSignal = ctx.signal
  visible = false
  const cached = (tab?: PrListKey) => plugin.request('prs.cache', tab ? { tab } : {}, { signal: ctx.signal }).catch(() => null)
  viewEdits = undefined
  running = ''
  pressed = undefined
  set(opening, '')
  workspace = undefined
  orderTaken = 0
  hidAt = 0
  // Another window can change any of them.
  ctx.subscriptions.push(storage.onDidChange(({ key }) => {
    for (const saved of [assignedOnly, hideInProgress, hidden]) if (key === saved.key) void saved.load()
    if (key === 'prs.folded') void loadFolds()
  }))
  // After the saved lists: one read before the change must not come back.
  ctx.subscriptions.push(settings.onDidChange(({ key }) => {
    if (key === IN_PROGRESS_SETTING) void recovery.then(() => loadLabels(true))
  }))
  assignedOnly.start()
  hideInProgress.start()
  hidden.start()
  const hiddenBefore = read(lastHidden) ?? []
  set(view, { ...read(view), ...read(lastView) })
  const stored = new Promise<void>(resolve => {
    const late = setTimeout(resolve, SAVED_WAIT_MS)
    void Promise.all([assignedOnly.load(), hideInProgress.load(), hidden.load(), loadLabels(), loadFolds(), loadFirstOrder()]).then(() => { clearTimeout(late); resolve() })
  }).then(() => {
    if (ctx.signal.aborted) return
    // Unreadable or stuck storage or settings.
    assignedOnly.settle()
    hideInProgress.settle()
    // The copy may be old: without the saved list nothing stays hidden, so no review request is missed.
    hidden.settle(true)
    if (read(labels) === null) set(labels, inProgressLabels(undefined))
  })
  recovery = Promise.all([cached(), ...lists.map(cached)]).then(async ([saved, ...pages]) => {
    await stored
    if (ctx.signal.aborted) return
    if (saved?.view) {
      if (viewEdits) saveView({ ...saved.view, ...viewEdits })
      else showView(saved.view)
    }
    const account = pages.find(entry => entry?.account)?.account
    if (!account) return
    const list: PrRead['list'] = {}
    const groups = { ...read(view).groups }
    lists.forEach((key, i) => {
      const cached = pages[i]
      if (cached?.account !== account || !cached.page) return
      list[key] = { ...cached.page, projects: rehide(cached.page.projects, hiddenBefore, hidden.value() ?? []) }
      if (cached.offset !== undefined) groups[key] = cached.offset
    })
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
    const list = { ...value.list }
    for (const tab of lists) {
      const page = list[tab]
      if (page?.projects.some(p => p.key === key))
        list[tab] = { ...page, stale: true, projects: merged ? page.projects.map(p => withoutMerged(p, new Set([`${key}#${merged}`]))) : page.projects }
    }
    set(state, { ...value, list })
    if (visible && !read(busy) && list[listOf(read(view).tab)]?.stale) void refresh()
  }))
  return () => {
    visible = false
    request?.abort()
    globalThis.removeEventListener?.('focus', focus)
  }
}

function select(value: string) {
  const next = tabs.find(key => key === value)
  if (!next || read(view).tab === next) return
  editView({ tab: next })
  void refresh()
}

/** A checkbox that narrows the review tab. Its last state is kept, and every window follows it. */
function savedCheckbox(key: string, last: Atom<boolean | null>, byDefault: boolean) {
  return savedChoice(key, last, saved => typeof saved === 'boolean' ? saved : byDefault, () => {
    if (visible && read(view).tab === 'review') void refresh()
  })
}

/** A choice kept in storage, with a copy in `last` for the first draw. `parse` gives the default for anything not saved. */
function savedChoice<T extends JsonValue>(key: string, last: Atom<T | null>, parse: (saved: unknown) => T, changed: (now: T, before: T) => void) {
  /** Null until known: nothing is drawn in a state that was not saved. */
  const shown = atom<T | null>(null)
  let known = false
  /** Presses made before the saved choice was read. */
  let edits: ((saved: T) => T)[] = []
  let turn = 0
  let saving = 0
  /** Takes the saved choice, at the start and when another window changes it. Never writes, so windows cannot chase each other. */
  async function load() {
    const signal = panelSignal
    const mine = ++turn
    const saved = await storage.get(key).catch(() => undefined)
    const before = read(shown)
    // A press made meanwhile wins over what was saved before it.
    if (saved === undefined || signal.aborted || (before !== null && (mine !== turn || saving))) return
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
      const saved = await storage.get(key).catch(() => undefined)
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
    start: () => { known = false; edits = []; set(shown, read(last)) },
    /** `strict`: the copy alone does not count either. */
    settle: (strict = false) => { if (read(shown) === null || (strict && !known && !edits.length)) set(shown, parse(undefined)) },
    /** `edit` makes the same change to what is saved, for a choice that must not replace one still unread. */
    press(value: T, edit?: (saved: T) => T) {
      if (!edit) known = true
      else if (!known) edits.push(edit)
      turn++
      saving++
      show(value)
      // Read back once saved: another window's change during the save was skipped above.
      void save().then(() => true, () => false).then(saved => {
        saving--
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
  const list: PrRead['list'] = {}
  for (const key of lists) {
    const page = value.list[key]
    if (page) list[key] = { ...page, projects: rehide(page.projects, before, now) }
  }
  set(state, { ...value, list })
  if (!now.length) set(hiddenOpen, false)
  // A read under way must stop asking for them.
  void plugin.request('prs.cache', { hidden: now }, { signal: panelSignal }).catch(() => {})
  if (visible && before.some(repo => !now.some(({ key }) => key === repo.key))) void refresh(refreshing())
}

/** Takes the labels from Orca's settings. Lists filtered by other ones are dropped, here and in the worker. */
async function loadLabels(changed = false) {
  const signal = panelSignal
  const turn = ++labelsTurn
  const setting = await settings.get(IN_PROGRESS_SETTING).catch(() => undefined)
  if (signal.aborted || turn !== labelsTurn) return
  const before = read(labels)
  if (setting !== undefined) set(labels, inProgressLabels(setting))
  if (!changed && (!before || String(before) === String(read(labels)))) return
  const { review, needsReview, ...list } = read(state).list
  set(state, { ...read(state), list })
  set(moreError, null)
  if (visible && hidesLabels(listOf(read(view).tab))) void refresh()
}

async function open(project: PrProject, pr: SidebarPr) {
  const id = `${project.key}#${pr.number}`
  if (running) {
    pressed = id === running ? undefined : [project, pr]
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
    const result = await plugin.request('prs.open', { account, key: project.key, number: pr.number }, { signal, timeoutMs: 120000 })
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
  if (!project.next || read(more) || read(busy) || !visible) return
  const signal = request?.signal
  if (!signal || signal.aborted) return
  const { account, list } = read(state)
  const page = list[key]
  if (!page) return
  set(more, project.key)
  set(moreError, null)
  try {
    const result = await plugin.request('prs.more', { account, tab: key, key: project.key, after: project.next }, { signal, timeoutMs: 120000 })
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

/** `hint` is the tooltip of an info icon beside it, as Orca's Checkbox has none; null until known. */
function checkbox(box: typeof assignedOnly, label: string, hint?: string | null) {
  const checked = box.value()
  // As tall as Orca's one-line Checkbox, or its smallest IconButton beside it, so the list below does not move.
  if (checked === null || hint === null) return <Box direction="row" gap="sm" align="center" height={hint === undefined ? 20 : 24}>{bar(16, 16)}{bar(96)}</Box>
  const input = <Checkbox label={label} checked={checked} onChange={box.press} />
  // No onPress, like the info icons in Orca's own settings: hover or keyboard focus shows the tooltip.
  return hint === undefined ? input : <Row gap="xs">{input}<IconButton icon="info" size="xs" variant="ghost" label={hint} /></Row>
}

/** The labels for a sentence: the first three, then how many more. Long names are cut: Orca's tooltip does not wrap. */
const someLabels = (names: string[]) => names.slice(0, 3).map(name => {
  const letters = Array.from(name)
  return letters.length > 16 ? `${letters.slice(0, 15).join('')}…` : name
}).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '')

function placeholderRow(j: number, tall: boolean) {
  return <ListItem key={j}>
    {rowLayout(bar(16, 16, 'full'), <Box gap="xs">{bar(j ? '68%' : '86%', 16)}{tall && bar('55%', 16)}</Box>,
      <>{labelChip(bar(8, 8, 'full'), bar(j ? 40 : 28))}{labelChip(bar(8, 8, 'full'), bar(48))}</>,
      bar(j ? 126 : 148), <Box gap="xs">{bar(j ? 86 : 104)}{tall && bar(74)}</Box>,
      <>{bar(12, 12, 'full')}{bar(12)}{bar(8)}</>)}
  </ListItem>
}

function placeholder(key: PrListKey) {
  const heading = (i: number) => <Box key={i} height={38} justify="center" width={i % 2 ? 128 : 96} paddingX="sm">
    {i === 0 ? <Skeleton lines={1} label={t('prs.loading')} /> : bar('100%')}
  </Box>
  return <Stack gap="xs">
    {key === 'all' ? Array.from({ length: 12 }, (_, i) => heading(i)) : [0, 1].map(i => <Box key={i} gap="xs">
      {heading(i)}
      <List>{[0, 1].map(j => placeholderRow(j, !i || !j))}</List>
    </Box>)}
  </Stack>
}

function rowDetails(pr: SidebarPr, message: string, failed: boolean, labelCount: number) {
  const theme = env.theme.colorScheme
  const state = pr.review === 'draft' ? 'draft' : 'open'
  const author = pr.author
  const time = '\u0000'
  const opened = pr.created === undefined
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
      {pr.created !== undefined && <Text size="xs" muted truncate><RelativeTime at={pr.created} muted />{after}</Text>}
    </>,
    message ? <Text size="xs" tone={failed ? 'warning' : 'neutral'} muted={!failed} truncate>{message}</Text> :
      (status || pr.updated !== undefined) && <>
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

function group({ project, rows, visibleRows, offset }: GroupPage, key: PrListKey, current: string | null, limit: number, labelCounts: number[]) {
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
      <List label={project.name}>{visibleRows.map((pr, i) => {
        const id = `${project.key}#${pr.number}`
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

function content(key: PrListKey, value: PrRead, query: string) {
  const page = value.list[key]
  if (!page && !read(error)) return placeholder(key)
  if (!page) return null
  const limit = Math.max(1, Math.min(PAGE, Math.floor(80 / page.projects.length)))
  const fold = read(folded)
  const { groups: pages, offsets: offsetsByGroup } = read(view)
  const groupOffset = pages[key] ?? 0
  const { focused, recent } = read(order)
  const top = [focused, ...recent]
  const rank = ({ key }: PrProject) => top.indexOf(key) + 1 || top.length + 1
  const projects = [...page.projects].sort((a, b) => rank(a) - rank(b))
  // Reserve up to four labels for each visible row before allocating extras in display order.
  // Orca refuses a panel over 5,000 nodes: a label takes five, a row of the open hidden list six.
  let remainingLabels = 320 - (read(hiddenOpen) ? Math.ceil((hidden.value()?.length ?? 0) * 6 / 5) : 0)
  const reserve = Math.floor(remainingLabels / 80)
  const groups = projects.flatMap((project): GroupPage[] => {
    const rows = project.rows.filter(pr => `${project.name} ${project.key} ${pr.title} #${pr.number} ${pr.author}`.toLowerCase().includes(query))
    if (!rows.length && (query || !(project.count || (project.loading && read(busy)) || read(held).includes(project.key)))) return []
    const expanded = query || !(fold[project.key] ?? (key === 'all'))
    const offset = Math.min(offsetsByGroup[`${key}:${project.key}`] ?? 0, Math.max(0, Math.ceil(rows.length / limit) - 1) * limit)
    const visibleRows = expanded ? rows.slice(offset, offset + limit) : null
    for (const row of visibleRows ?? []) remainingLabels -= Math.min(reserve, row.labels?.length ?? 0)
    return [{ project, rows, visibleRows, offset }]
  })
  const rendered = groups.map(page => {
    const labelCounts = (page.visibleRows ?? []).map(row => {
      const count = row.labels?.length ?? 0
      const reserved = Math.min(reserve, count)
      const extra = Math.min(count - reserved, remainingLabels)
      remainingLabels -= extra
      return reserved + extra
    })
    return group(page, key, value.current, limit, labelCounts)
  })
  const failed = page.projects.filter(project => project.error)
  const unread = loading(page)
  const allHidden = !page.projects.length && !groupOffset && !!hidden.value()?.length
  const left = hidesLabels(key) && read(labels)
  const wider = key === 'needsReview' || key === 'needsReviewAll'
  return <Stack gap="xs">
    {(groupOffset > 0 || page.more) && <Row gap="xs">
      {groupOffset > 0 && <Button size="sm" variant="ghost" onPress={() => refresh(true, groupOffset - 50)}>{t('prs.previous')}</Button>}
      {page.more && <Button size="sm" variant="ghost" onPress={() => refresh(true, groupOffset + 50)}>{t('prs.more')}</Button>}
    </Row>}
    {groups.length ? rendered : !!page.at && !unread && <EmptyState description={allHidden ? t('prs.allHiddenHint') : undefined}
      title={!allHidden && !query && left && left.length ? t('prs.noneLeft', { labels: someLabels(left) })
        : t(allHidden ? 'prs.allHidden' : query ? 'prs.noMatch' : wider ? 'prs.noNeedsReview' : key === 'mine' ? 'prs.noMine' : key === 'all' ? 'prs.noAll' : 'prs.noReview')}>
      {(key === 'mine' || wider) && !query && !allHidden && <Button size="sm" variant="ghost" onPress={() => select('all')}>{t('prs.showAll')}</Button>}
    </EmptyState>}
    {query && unread && read(busy) && <Skeleton lines={1} label={t('prs.loading')} />}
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
      request?.abort()
      queueMicrotask(() => { set(manual, false); set(hiddenOpen, false); loadHiddenOrder() })
    }
    else queueMicrotask(() => { if (visible) void refresh() })
  }
  setLocale(env.locale)
  const value = read(state)
  const { tab: selected, search, groups } = read(view)
  const query = search.trim().toLowerCase()
  const names = read(labels)
  const list = listOf(selected)
  const when = value.list[list]?.at || undefined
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
            <IconButton icon="refresh" variant="outline" label={t('prs.refresh')} onPress={() => { if (!refreshing()) return refresh(true, groups[list]) }} />
          </Box>
          {spinning && <Spinner label={t('prs.loading')} labelHidden />}
        </Box>
      </Row>
    </Row>
    <Input label={t('prs.search')} labelHidden placeholder={t('prs.search')} type="search" value={search} onChange={s => editView({ search: s, offsets: {} })} />
    <Tabs label={t('prs.title')} value={selected} onChange={select}>
      {tabs.map(key => {
        const page = value.list[listOf(key)]
        const count = page?.at && !loading(page) ? page.projects.reduce((n, project) => n + project.count, 0) : undefined
        return <Tab key={key} value={key} label={`${t(`prs.${key}`)}${count === undefined ? '' : ` ${count.toLocaleString(env.locale)}`}`}>
          {selected === key && shown && (key === 'review' ? <Stack gap="xs">
            {checkbox(assignedOnly, t('prs.assignedOnly'))}
            {names?.length !== 0 && checkbox(hideInProgress, t('prs.hideInProgress'), names && t('prs.hideInProgressHint', { labels: someLabels(names) }))}
            {content(list, value, query)}
          </Stack> : content(key, value, query))}
        </Tab>
      })}
    </Tabs>
    {failure && <Callout tone="warning" title={when ? t('prs.refreshFailed') : undefined}>{text(failure)}</Callout>}
    {hiddenList()}
  </Box>
}
