import { atom, Box, Button, Callout, Collapsible, EmptyState, env, Heading, IconButton, Image, Input, List, ListItem, on, plugin, read, RelativeTime, Row, set, Skeleton, Stack, Tab, Tabs, Text, type PanelContext } from 'orca'
import { codeOf, setLocale, t, text } from '../src/i18n'
import type { PrProject, PrRead, PrTab, SidebarPr } from 'orca'

const tabs: PrTab[] = ['review', 'mine', 'all']
const tab = atom<PrTab>('review')
const folded = atom<Record<string, boolean>>('prs.folded', {}, { persist: 'storage' })
const search = atom('')
const state = atom<PrRead>({ account: '', list: {}, current: null })
const busy = atom(true)
const error = atom('')
const opening = atom('')
const openError = atom<{ id: string; message: string } | null>(null)
const more = atom('')
const moreError = atom<{ id: string; message: string } | null>(null)
const offsets = atom<Record<string, number>>({})
const PAGE = 20
const checking = atom(true)
const groupOffset = atom(0)
let visibility: PanelContext['visible']
let visible = false
let request: AbortController | undefined

function clear() {
  set(state, { account: '', list: {}, current: null })
  set(offsets, {})
  set(groupOffset, 0)
  set(openError, null)
  set(moreError, null)
}

function fail(message: string) {
  clear()
  set(error, message)
}

async function refresh(force = true, offset = 0) {
  if (!read(visibility)) return
  request?.abort()
  const signal = (request = new AbortController()).signal
  set(checking, true)
  set(busy, true)
  set(error, '')
  try {
    const verified = await plugin.request('prs.account', {}, { signal })
    if (signal.aborted) return
    if (!verified.ok) return fail(verified.error)
    const account = verified.value
    if (read(state).account !== account) {
      clear()
      offset = 0
    }
    const selected = read(tab)
    if (!force && read(state).list[selected]) {
      const current = await plugin.request('prs.current', {}, { signal }).catch(() => null)
      if (!signal.aborted) set(state, { ...read(state), current })
      return
    }
    set(checking, false)
    const result = await plugin.request('prs.read', { tab: selected, account, offset }, { signal, timeoutMs: 120000 })
    if (signal.aborted) return
    if (!result.ok) return fail(result.error)
    set(offsets, {})
    set(groupOffset, offset)
    set(state, { ...result.value, list: { ...read(state).list, ...result.value.list } })
  } catch (e) {
    if (!signal.aborted) fail(String(e))
  } finally {
    if (!signal.aborted) {
      set(checking, false)
      set(busy, false)
    }
  }
}

export function setup(ctx: PanelContext) {
  visibility = ctx.visible
  visible = false
  const focus = () => { if (visible) void refresh(false, read(groupOffset)) }
  globalThis.addEventListener?.('focus', focus)
  ctx.subscriptions.push(on('workspace.changed', focus))
  ctx.subscriptions.push(plugin.on('prs.active', current => set(state, { ...read(state), current })))
  return () => {
    visible = false
    request?.abort()
    globalThis.removeEventListener?.('focus', focus)
  }
}

function select(value: string) {
  const next = tabs.find(key => key === value)
  if (!next || read(tab) === next) return
  set(tab, next)
  void refresh(true)
}

async function open(project: PrProject, pr: SidebarPr) {
  if (read(opening)) return
  const id = `${project.key}#${pr.number}`
  const { account } = read(state)
  set(opening, id)
  set(openError, null)
  try {
    const result = await plugin.request('prs.open', { account, key: project.key, number: pr.number }, { timeoutMs: 120000 })
    if (!result.ok && ['prs.account', 'gh.err.auth', 'gh.err.noGh', 'gh.err.network'].includes(codeOf(result.error) ?? '')) fail(result.error)
    else if (!result.ok) set(openError, { id, message: result.error })
    else if (read(state).account === account) set(state, { ...read(state), current: result.value })
  } catch (e) {
    set(openError, { id, message: String(e) })
  } finally {
    set(opening, '')
  }
}

async function loadMore(project: PrProject, key: PrTab, limit: number) {
  if (!project.next || read(more) || !visible) return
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
    if (signal.aborted || account !== current.account || page.at !== latest?.at) return
    if (!result.ok && ['prs.account', 'gh.err.auth', 'gh.err.noGh', 'gh.err.network'].includes(codeOf(result.error) ?? '')) fail(result.error)
    else if (!result.ok) set(moreError, { id: project.key, message: result.error })
    else {
      const next = result.value
      const known = new Set(project.rows.map(pr => pr.number))
      const rows = [...project.rows, ...next.rows.filter(pr => !known.has(pr.number))]
      const offset = Math.max(0, Math.ceil(project.rows.length / limit) - 1) * limit
      if (rows.length > offset + limit) set(offsets, { ...read(offsets), [`${key}:${project.key}`]: offset + limit })
      set(state, { ...current, list: { ...current.list, [key]: {
        ...latest, projects: latest.projects.map(p => p.key === project.key ? { ...p, count: next.count, next: next.next, rows } : p)
      } } })
    }
  } catch (e) {
    if (!signal.aborted) fail(String(e))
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

  return <Row gap="xs" align="start">
    {glyph(`${state}-${theme}`, state === 'draft' && !message ? '' : t(`prs.${state}`), 16)}
    <Box grow>
      <Stack gap="xs">
        <Text weight="semibold">{pr.title}</Text>
        {(!!labels?.length || !!moreLabels) && <Row gap="xs" wrap>
          {labels?.map(({ name, color }, i) => <Box key={i} direction="row" gap="xs" paddingX="xs"
            maxWidth="100%" radius="full" border>
            {glyph(labelDot(color), '', 8)}
            <Text size="xs" truncate>{name}</Text>
          </Box>)}
          {!!moreLabels && <Text size="xs" muted>{`+${moreLabels.toLocaleString(env.locale)}`}</Text>}
        </Row>}
        <Row gap="xs" wrap>
          <Text size="xs" muted>{`#${pr.number}`}{opened && ' · '}{before?.trimEnd()}</Text>
          {pr.created !== undefined && <Text size="xs" muted truncate><RelativeTime at={pr.created} muted />{after}</Text>}
        </Row>
        {(message || status || pr.updated !== undefined || pr.checks || pr.comments) && <Row gap="xs" justify="between" align="end">
          <Box direction="row" gap="xs" wrap grow>
            {message ? <Text size="xs" tone={failed ? 'warning' : 'neutral'} muted={!failed} truncate>{message}</Text> : <>
              {status && <Text size="xs" muted truncate>{status + (pr.updated === undefined ? '' : ' ·')}</Text>}
              {pr.updated !== undefined && <Text size="xs" muted truncate>{updateBefore}<RelativeTime at={pr.updated} muted />{updateAfter}</Text>}
            </>}
          </Box>
          {(pr.checks || pr.comments) && <Box direction="row" gap="xs" shrink={false}>
            {pr.checks && glyph(`${pr.checks}-${theme}`, t(`prs.${pr.checks}`), 12)}
            {!!pr.comments && glyph(`comments-${theme}`, t('prs.comments'), 12)}
            {!!pr.comments && <Text size="xs" muted>{pr.comments.toLocaleString(env.locale)}</Text>}
          </Box>}
        </Row>}
      </Stack>
    </Box>
  </Row>
}

type GroupPage = { project: PrProject; rows: SidebarPr[]; visibleRows: SidebarPr[] | null; offset: number }

function group({ project, rows, visibleRows, offset }: GroupPage, key: PrTab, current: string | null, limit: number, labelCounts: number[]) {
  const id = `${key}:${project.key}`
  const move = (to: number) => set(offsets, { ...read(offsets), [id]: to })
  const moreRows = offset + limit < rows.length
  const failure = read(openError)
  const failedPr = rows.find(pr => failure?.id === `${project.key}#${pr.number}`)
  return <Collapsible key={project.key} title={`(${project.count.toLocaleString(env.locale)}) ${project.name}`} open={visibleRows !== null}
    onChange={next => set(folded, { ...read(folded), [project.key]: !next })}>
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
      {read(moreError)?.id === project.key && <Callout tone="danger">{text(read(moreError)?.message)}</Callout>}
    </Stack>}
  </Collapsible>
}

function content(key: PrTab, value: PrRead, query: string) {
  const page = value.list[key]
  if (!page && read(busy) && !read(error)) return <Skeleton lines={4} label={t('prs.loading')} />
  if (!page) return null
  const limit = Math.max(1, Math.min(PAGE, Math.floor(80 / page.projects.length)))
  const fold = read(folded)
  const offsetsByGroup = read(offsets)
  // Reserve up to four labels for each visible row before allocating extras in display order.
  let remainingLabels = 320
  const groups = page.projects.flatMap((project): GroupPage[] => {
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
    {page.warning && <Callout tone="warning">{text(page.warning)}</Callout>}
    {!!failed.length && <Callout tone="warning" title={t('prs.partial')}>
      {failed.map(project => <Text key={project.key} size="sm">{project.name} · {text(project.error ?? '')}</Text>)}
    </Callout>}
    {(read(groupOffset) > 0 || page.more) && <Row gap="xs">
      {read(groupOffset) > 0 && <Button size="sm" variant="ghost" onPress={() => refresh(true, read(groupOffset) - 50)}>{t('prs.previous')}</Button>}
      {page.more && <Button size="sm" variant="ghost" onPress={() => refresh(true, read(groupOffset) + 50)}>{t('prs.more')}</Button>}
    </Row>}
    {groups.length ? rendered : <EmptyState title={t(query ? 'prs.noMatch' : key === 'review' ? 'prs.noReview' : key === 'mine' ? 'prs.noMine' : 'prs.noAll')}>
      {key !== 'all' && !query && <Button size="sm" variant="ghost" onPress={() => select('all')}>{t('prs.showAll')}</Button>}
    </EmptyState>}
  </Stack>
}

export default function Sidebar() {
  const shown = read(visibility)
  const transitioning = shown !== visible
  if (transitioning) {
    visible = shown
    if (!shown) request?.abort()
    else queueMicrotask(() => { if (visible) void refresh(false, read(groupOffset)) })
  }
  setLocale(env.locale)
  const value = read(state)
  const saved = read(tab)
  const selected = tabs.includes(saved) ? saved : 'review'
  const query = read(search).trim().toLowerCase()
  const verified = shown && !transitioning && !read(checking)
  const when = verified ? value.list[selected]?.at : undefined
  const updating = read(busy)
  const failure = read(error)
  return <Box gap="sm">
    <Row align="center" justify="between">
      <Heading level={2}>{t('prs.title')}</Heading>
      <Row gap="xs" align="center">
        {when && <RelativeTime at={when} muted />}
        <IconButton icon="refresh" label={t('prs.refresh')} disabled={updating} onPress={() => refresh(true, read(groupOffset))} />
      </Row>
    </Row>
    <Input label={t('prs.search')} labelHidden placeholder={t('prs.search')} type="search" value={read(search)} onChange={s => { set(search, s); set(offsets, {}) }} />
    {updating && !!when && <Callout>{t('prs.refreshing')}</Callout>}
    {failure && <Callout tone="warning">{text(failure)}</Callout>}
    <Tabs label={t('prs.title')} value={selected} onChange={select}>
      {tabs.map(key => {
        const count = verified ? value.list[key]?.projects.reduce((n, project) => n + project.count, 0) : undefined
        return <Tab key={key} value={key} label={`${t(`prs.${key}`)}${count === undefined ? '' : ` ${count.toLocaleString(env.locale)}`}`}>
          {selected === key && shown && (!verified ? <Skeleton lines={4} label={t('prs.loading')} /> : content(key, value, query))}
        </Tab>
      })}
    </Tabs>
  </Box>
}
