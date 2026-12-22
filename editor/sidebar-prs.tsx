import { atom, Box, Button, Callout, Collapsible, EmptyState, env, Heading, IconButton, Input, List, ListItem, on, plugin, read, RelativeTime, Row, set, Skeleton, Stack, Tab, Tabs, Text, type PanelContext } from 'orca'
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

function group(project: PrProject, key: PrTab, rows: SidebarPr[], current: string | null, query: string, limit: number) {
  const fold = read(folded)
  const openByDefault = key !== 'all'
  const expanded = query ? true : !(fold[project.key] ?? !openByDefault)
  const id = `${key}:${project.key}`
  const offset = Math.min(read(offsets)[id] ?? 0, Math.max(0, Math.ceil(rows.length / limit) - 1) * limit)
  const move = (to: number) => set(offsets, { ...read(offsets), [id]: to })
  const moreRows = offset + limit < rows.length
  const failure = read(openError)
  const failedPr = rows.find(pr => failure?.id === `${project.key}#${pr.number}`)
  return <Collapsible key={project.key} title={`(${project.count.toLocaleString(env.locale)}) ${project.name}`} open={expanded}
    onChange={next => set(folded, { ...read(folded), [project.key]: !next })}>
    {expanded && <Stack gap="xs">
      {failedPr && <Callout tone="warning" title={`${t('prs.openFailed')} #${failedPr.number}`}>{text(failure?.message)}</Callout>}
      <List label={project.name}>{rows.slice(offset, offset + limit).map(pr => {
        const id = `${project.key}#${pr.number}`
        const isOpening = read(opening) === id
        const reason = failure?.id === id ? text(failure.message) : ''
        return <ListItem key={id} title={pr.title} current={id === current} disabled={!!read(opening)} onPress={() => open(project, pr)}>
          <Text size="xs" muted truncate>{`#${pr.number} · ${pr.author || t('prs.unknown')} · `}<RelativeTime at={pr.updated} /></Text>
          <Text size="xs" tone={reason ? 'warning' : 'neutral'} muted={!reason} truncate>
            {reason || (isOpening ? t('prs.opening') : pr.attention.length ? pr.attention.map((flag, i) =>
              <Text key={flag} size="xs" tone={flag === 'failed' ? 'danger' : 'neutral'} muted={flag !== 'failed'}>
                {i > 0 ? ' · ' : ''}{t(`prs.${flag}`)}
              </Text>
            ) : '\u00a0')}
          </Text>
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
  const groups = page.projects.flatMap(project => {
    const rows = project.rows.filter(pr => `${project.name} ${project.key} ${pr.title} #${pr.number} ${pr.author}`.toLowerCase().includes(query))
    return rows.length || (!query && project.count) ? [group(project, key, rows, value.current, query, limit)] : []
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
    {groups.length ? groups : <EmptyState title={t(query ? 'prs.noMatch' : key === 'review' ? 'prs.noReview' : key === 'mine' ? 'prs.noMine' : 'prs.noAll')}>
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
