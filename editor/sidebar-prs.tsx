import { atom, Box, Button, Callout, Checkbox, Collapsible, EmptyState, env, Heading, IconButton, Image, Input, List, ListItem, on, plugin, read, RelativeTime, Row, set, Skeleton, Spinner, Stack, storage, Tab, Tabs, Text, type OrcaNode, type PanelContext } from 'orca'
import { codeOf, setLocale, t, text } from '../src/i18n'
import type { PrListKey, PrOrder, PrProject, PrRead, PrTab, PrView, SidebarPr } from 'orca'

const tabs: PrTab[] = ['review', 'mine', 'all']
const lists: PrListKey[] = [...tabs, 'needsReview']
const view = atom<PrView>({ tab: 'review', search: '', offsets: {}, groups: {} })
// Not `persist: 'storage'`: Orca holds the panel's first draw until such an atom has loaded.
const folded = atom<Record<string, boolean>>({})
/** Null until known: the box is never drawn in a state that was not saved. */
const assignedOnly = atom<boolean | null>(null)
// Orca hands `persist: 'plugin'` values over with the message every first draw waits for anyway, so these copies of
// what was last saved cost no wait. Other windows' changes do not reach them: read them in setup() only.
const lastAssigned = atom<boolean | null>('prs.lastAssigned', null, { persist: 'plugin' })
const lastView = atom<Pick<PrView, 'tab' | 'search'> | null>('prs.lastView', null, { persist: 'plugin' })
const state = atom<PrRead>({ account: '', list: {}, current: null })
// Taken while the panel is hidden or when the workspace changes, never on a press or a refresh: rows must not move under the pointer.
const order = atom<PrOrder>({ focused: null, recent: [] })
const busy = atom(true)
/** The running refresh was asked for by the person. */
const manual = atom(false)
const error = atom('')
const opening = atom('')
const openError = atom<{ id: string; message: string } | null>(null)
const more = atom('')
const moreError = atom<{ id: string; message: string } | null>(null)
const PAGE = 20
const FRESH_MS = 5 * 60_000
const SAVED_WAIT_MS = 2000
let visibility: PanelContext['visible']
let panelSignal: AbortSignal
let visible = false
let assignedTurn = 0
let savingAssigned = 0
let request: AbortController | undefined
let orderAsked = 0
let orderTaken = 0
let workspace: string | null | undefined
let reviewRevision = 0
let currentRevision = 0
let accountRevision = 0
let recovery: Promise<void>
let viewEdits: Partial<PrView> | undefined
let foldEdits = 0

const refreshing = () => read(manual) && read(busy)
const listOf = (tab: PrTab): PrListKey => tab === 'review' && read(assignedOnly) === false ? 'needsReview' : tab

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
    const verified = await plugin.request('prs.account', {}, { signal })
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
    if (!force && page && !page.stale && Date.now() - page.at < FRESH_MS) {
      const current = await plugin.request('prs.current', {}, { signal }).catch(() => null)
      if (!signal.aborted && currentRevision === revision) set(state, { ...read(state), current })
      return
    }
    const result = await plugin.request('prs.read', { tab: selected, account, offset }, { signal, timeoutMs: 120000 })
    if (signal.aborted) return
    if (!result.ok) {
      if (accountFailure(result.error)) return fail(result.error)
      set(error, result.error)
      return
    }
    if (result.value.account !== account) return fail(t('prs.account'))
    const next = result.value.list[selected]
    if (!next) return
    const samePage = offset === (read(view).groups[selected] ?? 0)
    const previous = read(state)
    set(state, { account, list: { ...previous.list, [selected]:
      revisionAtStart !== reviewRevision ? { ...next, stale: true } : next },
      current: currentRevision === revision ? result.value.current : previous.current })
    if (!samePage) {
      const saved = read(view)
      saveView({ ...saved, groups: { ...saved.groups, [selected]: offset },
        offsets: Object.fromEntries(Object.entries(saved.offsets).filter(([key]) => !key.startsWith(selected + ':'))) })
    }
  } catch (e) {
    if (!signal.aborted) set(error, String(e))
  } finally {
    if (!signal.aborted) {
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
  workspace = undefined
  orderTaken = 0
  // Another window can change either one.
  ctx.subscriptions.push(storage.onDidChange(({ key }) => {
    if (key === 'prs.assignedOnly') void loadAssigned()
    if (key === 'prs.folded') void loadFolds()
  }))
  set(assignedOnly, read(lastAssigned))
  set(view, { ...read(view), ...read(lastView) })
  const stored = new Promise<void>(resolve => {
    const late = setTimeout(resolve, SAVED_WAIT_MS)
    void Promise.all([loadAssigned(), loadFolds(), loadFirstOrder()]).then(() => { clearTimeout(late); resolve() })
  }).then(() => {
    // Unreadable or stuck storage: on is the default, and it is the smaller list.
    if (!ctx.signal.aborted && read(assignedOnly) === null) set(assignedOnly, true)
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
      if (cached?.account !== account) return
      list[key] = cached.page
      if (cached.offset !== undefined) groups[key] = cached.offset
    })
    set(view, { ...read(view), groups })
    set(state, { account, list, current: read(state).current })
  })
  const focus = () => { if (visible && !refreshing()) void refresh() }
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
  ctx.subscriptions.push(plugin.on('prs.reviewed', async ({ account, key }) => {
    await recovery
    if (ctx.signal.aborted) return
    const value = read(state)
    if (account !== value.account) return
    reviewRevision++
    const list = { ...value.list }
    for (const tab of lists) {
      const page = list[tab]
      if (page?.projects.some(p => p.key === key)) list[tab] = { ...page, stale: true }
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

/** Takes the saved choice, at the start and when another window changes it. Never writes, so windows cannot chase each other. */
async function loadAssigned() {
  const signal = panelSignal
  const turn = ++assignedTurn
  const saved = await storage.get('prs.assignedOnly').catch(() => undefined)
  const shown = read(assignedOnly)
  // A press made meanwhile wins over what was saved before it.
  if (saved === undefined || signal.aborted || (shown !== null && (turn !== assignedTurn || savingAssigned))) return
  const value = saved !== false
  set(lastAssigned, value)
  if (value === shown) return
  set(assignedOnly, value)
  // Nothing was read for an unknown choice: the first refresh waits for it.
  if (shown !== null && visible && read(view).tab === 'review') void refresh()
}

function limitToAssigned(value: boolean) {
  assignedTurn++
  savingAssigned++
  set(assignedOnly, value)
  void refresh()
  // Read back once saved: another window's change during the save was skipped above.
  void storage.set('prs.assignedOnly', value).then(() => true, () => false).then(saved => {
    savingAssigned--
    if (saved) void loadAssigned()
  })
}

async function open(project: PrProject, pr: SidebarPr) {
  if (read(opening)) return
  const id = `${project.key}#${pr.number}`
  const { account } = read(state)
  const revision = accountRevision
  const selectionRevision = currentRevision
  const signal = panelSignal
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
    if (!signal.aborted) set(opening, '')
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

function placeholder(key: PrListKey) {
  const heading = (i: number) => <Box key={i} height={38} justify="center" width={i % 2 ? 128 : 96} paddingX="sm">
    {i === 0 ? <Skeleton lines={1} label={t('prs.loading')} /> : bar('100%')}
  </Box>
  return <Stack gap="xs">
    {key === 'all' ? Array.from({ length: 12 }, (_, i) => heading(i)) : [0, 1].map(i => <Box key={i} gap="xs">
      {heading(i)}
      <List>{[0, 1].map(j => <ListItem key={j}>
        {rowLayout(bar(16, 16, 'full'), <Box gap="xs">{bar(j ? '68%' : '86%', 16)}{(!i || !j) && bar('55%', 16)}</Box>,
          <>{labelChip(bar(8, 8, 'full'), bar(j ? 40 : 28))}{labelChip(bar(8, 8, 'full'), bar(48))}</>,
          bar(j ? 126 : 148), <Box gap="xs">{bar(j ? 86 : 104)}{(!i || !j) && bar(74)}</Box>,
          <>{bar(12, 12, 'full')}{bar(12)}{bar(8)}</>)}
      </ListItem>)}</List>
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
  return <Collapsible key={project.key} title={`(${project.count.toLocaleString(env.locale)}) ${project.name}`} open={visibleRows !== null}
    onChange={next => saveFolds({ ...read(folded), [project.key]: !next })}>
    {visibleRows && <Stack gap="xs">
      {failedPr && <Callout tone="warning" title={`${t('prs.openFailed')} #${failedPr.number}`}>{text(failure?.message)}</Callout>}
      <List label={project.name}>{visibleRows.map((pr, i) => {
        const id = `${project.key}#${pr.number}`
        const isOpening = read(opening) === id
        const reason = failure?.id === id ? text(failure.message) : ''
        return <ListItem key={id} current={id === current} disabled={!!read(opening)} onPress={() => open(project, pr)}>
          {rowDetails(pr, reason || (isOpening ? t('prs.opening') : ''), !!reason, labelCounts[i]!)}
        </ListItem>
      })}</List>
      {(!!offset || moreRows || project.next) && <Row gap="xs" wrap>
        {!!offset && <Button size="sm" variant="ghost" onPress={() => move(offset - limit)}>{t('prs.previous')}</Button>}
        {moreRows && <Button size="sm" variant="ghost" onPress={() => move(offset + limit)}>{t('prs.next')}</Button>}
        {!moreRows && project.next && <Button size="sm" variant="ghost" disabled={!!read(more)} onPress={() => loadMore(project, key, limit)}>{t(read(more) === project.key ? 'prs.loading' : 'prs.more')}</Button>}
      </Row>}
      {read(moreError)?.id === id && <Callout tone="danger">{text(read(moreError)?.message)}</Callout>}
    </Stack>}
  </Collapsible>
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
  let remainingLabels = 320
  const groups = projects.flatMap((project): GroupPage[] => {
    const rows = project.rows.filter(pr => `${project.name} ${project.key} ${pr.title} #${pr.number} ${pr.author}`.toLowerCase().includes(query))
    if (!rows.length && (query || !project.count)) return []
    const expanded = query || !(fold[project.key] ?? (key === 'all'))
    const offset = Math.min(offsetsByGroup[`${key}:${project.key}`] ?? 0, Math.max(0, Math.ceil(rows.length / limit) - 1) * limit)
    const visibleRows = expanded ? rows.slice(offset, offset + limit) : null
    for (const row of visibleRows ?? []) remainingLabels -= Math.min(4, row.labels?.length ?? 0)
    return [{ project, rows, visibleRows, offset }]
  })
  const rendered = groups.map(page => {
    const labelCounts = (page.visibleRows ?? []).map(row => {
      const count = row.labels?.length ?? 0
      const reserved = Math.min(4, count)
      const extra = Math.min(count - reserved, remainingLabels)
      remainingLabels -= extra
      return reserved + extra
    })
    return group(page, key, value.current, limit, labelCounts)
  })
  const failed = page.projects.filter(project => project.error)
  return <Stack gap="xs">
    {(groupOffset > 0 || page.more) && <Row gap="xs">
      {groupOffset > 0 && <Button size="sm" variant="ghost" onPress={() => refresh(true, groupOffset - 50)}>{t('prs.previous')}</Button>}
      {page.more && <Button size="sm" variant="ghost" onPress={() => refresh(true, groupOffset + 50)}>{t('prs.more')}</Button>}
    </Row>}
    {groups.length ? rendered : <EmptyState title={t(query ? 'prs.noMatch' : key === 'review' ? 'prs.noReview' : key === 'needsReview' ? 'prs.noNeedsReview' : key === 'mine' ? 'prs.noMine' : 'prs.noAll')}>
      {(key === 'mine' || key === 'needsReview') && !query && <Button size="sm" variant="ghost" onPress={() => select('all')}>{t('prs.showAll')}</Button>}
    </EmptyState>}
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
      queueMicrotask(() => { set(manual, false); loadHiddenOrder() })
    }
    else queueMicrotask(() => { if (visible) void refresh() })
  }
  setLocale(env.locale)
  const value = read(state)
  const { tab: selected, search, groups } = read(view)
  const query = search.trim().toLowerCase()
  const assigned = read(assignedOnly)
  const list = listOf(selected)
  const when = value.list[list]?.at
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
        const count = value.list[listOf(key)]?.projects.reduce((n, project) => n + project.count, 0)
        return <Tab key={key} value={key} label={`${t(`prs.${key}`)}${count === undefined ? '' : ` ${count.toLocaleString(env.locale)}`}`}>
          {selected === key && shown && (key === 'review' ? <Stack gap="xs">
            {/* As tall as Orca's one-line Checkbox, so the list below does not move. */}
            {assigned === null ? <Box direction="row" gap="sm" align="center" height={20}>{bar(16, 16)}{bar(148)}</Box> :
              <Checkbox label={t('prs.assignedOnly')} checked={assigned} onChange={limitToAssigned} />}
            {content(list, value, query)}
          </Stack> : content(key, value, query))}
        </Tab>
      })}
    </Tabs>
    {failure && <Callout tone="warning" title={when ? t('prs.refreshFailed') : undefined}>{text(failure)}</Callout>}
  </Box>
}
