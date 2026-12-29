import type { PrFilter, PrFilterChange, PrFilterSet, PrTerm } from 'orca'

/** The person, a login, or an app such as `app/dependabot`. */
const person = (value: string) => /^(@me|(app\/)?[a-z\d][\w-]{0,99})$/i.test(value)
/** Kept relative and worked out at each search: GitHub's own `@today-2d` finds nothing through the API. */
const age = (value: string) => /^(older|newer) [1-9]\d{0,2} (hours|days)$/.test(value)
/** What each qualifier may be asked for. GitHub answers 0 without an error for one it does not know, so nothing else reaches a search. */
const VALUES: Record<PrTerm['field'], (value: string) => boolean> = {
  'review-requested': person,
  author: person,
  'reviewed-by': person,
  commenter: person,
  mentions: person,
  assignee: person,
  status: value => ['success', 'failure', 'pending'].includes(value),
  // GitHub looks for whole words. It ignores signs, and signs alone find nothing.
  title: value => value.length <= 100 && /[\p{L}\p{N}]/u.test(value) && !/[\p{C}"\\]/u.test(value),
  base: value => value.length <= 200 && /^[^\s\p{C}"\\]+$/u.test(value),
  comments: value => /^[<>]=\d{1,4}$/.test(value),
  created: age,
  updated: age,
  merged: age,
  closed: age,
  state: value => ['open', 'closed', 'merged', 'unmerged'].includes(value),
  draft: value => value === 'true' || value === 'false',
  review: value => ['none', 'required', 'approved', 'changes_requested'].includes(value),
  label: value => !!value.trim() && value.length <= 200
}

const ONE: PrTerm['field'][] = ['draft', 'comments', 'created', 'updated', 'merged', 'closed']
export const PEOPLE: PrTerm['field'][] = ['review-requested', 'author', 'reviewed-by', 'commenter', 'mentions', 'assignee']
export const FIELDS = Object.keys(VALUES) as PrTerm['field'][]

function validTerm(term: unknown): term is PrTerm {
  const { field, not, values } = (term ?? {}) as Partial<PrTerm>
  return typeof field === 'string' && Object.hasOwn(VALUES, field) && (not === undefined || not === true) &&
    Array.isArray(values) && values.length > 0 && values.length <= 10 && values.every(value => typeof value === 'string' && VALUES[field](value)) &&
    // The opposite of these is written with the other value.
    (!ONE.includes(field) || (values.length === 1 && (!not || field === 'draft')))
}
export const validTerms = (terms: unknown): terms is PrTerm[] => Array.isArray(terms) && terms.length > 0 && terms.length <= 10 && terms.every(validTerm)

export function validSet(set: unknown): set is PrFilterSet {
  const { show, narrow } = (set ?? {}) as Partial<PrFilterSet>
  return [show, narrow].every(group => Array.isArray(group) && group.every(validTerms))
}

const STATES = { open: 'is:open', closed: 'is:closed', merged: 'is:merged', unmerged: '(is:closed is:unmerged)' } as const
const lifecycle = (terms: PrTerm[]) => terms.some(({ field }) => field === 'state' || field === 'closed' || field === 'merged')
export const explicitState = ({ show, narrow }: PrFilterSet) => [...show, ...narrow].some(lifecycle)

const quoted = (value: string) => `"${value.replace(/[\\"]/g, '\\$&')}"`
function termText({ field, not, values }: PrTerm, me: string) {
  // Only labels may be joined with a comma: GitHub finds nothing for `author:a,b`.
  if (field === 'label') return `${not ? '-' : ''}label:${values.map(quoted).join(',')}`
  const texts = values.map(value => {
    // `-"word" in:title` finds nothing.
    if (field === 'title') return `${not ? 'NOT ' : ''}${quoted(value)} in:title`
    if (field === 'state') return `${not ? 'NOT ' : ''}${STATES[value as keyof typeof STATES]}`
    const [side, n, unit] = value.split(' ')
    const text = field === 'base' ? quoted(value) : value === '@me' ? me
      : (field === 'created' || field === 'updated' || field === 'merged' || field === 'closed') && me !== '@me' ? `${side === 'older' ? '<' : '>'}${new Date(Date.now() - Number(n) * (unit === 'days' ? 24 : 1) * 3_600_000).toISOString().slice(0, 19)}Z` : value
    return `${not ? '-' : ''}${field}:${text}`
  })
  return not || texts.length < 2 ? texts.join(' ') : `(${texts.join(' OR ')})`
}

/** The GitHub search of a set of filters: any of `show`, and all of `narrow`. Empty for every open PR. With `@me` it is not sent
 *  but names the set's list, so an age stays as it is saved. */
export function searchOf(set: PrFilterSet, me = '@me'): string {
  if (explicitState(set)) return githubSearchOf(set, me)
  const { show, narrow } = set
  const texts = show.map(terms => terms.map(term => termText(term, me)).join(' '))
  const any = texts.length > 1 ? `(${texts.map((text, i) => show[i]!.length > 1 ? `(${text})` : text).join(' OR ')})` : texts[0]
  return [any, ...narrow.flat().map(term => termText(term, me))].filter(Boolean).join(' ')
}

/** Each show filter keeps its open scope unless it asks about a lifecycle state. Narrow filters intersect the result. */
export function githubSearchOf(set: PrFilterSet, account: string): string {
  if (!explicitState(set)) return `is:open ${searchOf(set, account)}`.trim()
  const branch = (terms: PrTerm[]) => terms.map(term => termText(term, account)).join(' ')
  const branches = set.show.map(terms => {
    const condition = branch(terms)
    return `(${lifecycle(terms) ? '' : 'is:open '}${condition})`
  })
  const any = branches.length ? `(${branches.join(' OR ')})` : ''
  return [any, ...set.narrow.map(branch)].filter(Boolean).join(' ')
}

/** The filters that are on. */
export function setOf(filters: PrFilter[]): PrFilterSet {
  const on = (group: PrFilter['group']) => filters.filter(filter => filter.on && filter.group === group).map(filter => filter.terms)
  return { show: on('show'), narrow: on('narrow') }
}

const WIP = ['WIP', 'DMG']

/** What 0.10.0 and older saved: a tab, two checkboxes and the text of the label setting. Anything unknown counts as never changed. */
export type OldChoices = { tab?: unknown; assignedOnly?: unknown; hideInProgress?: unknown; labels: string[] }

/** The built-in filters, turned on so that they show the list the old choices showed. */
export function builtIns({ tab, assignedOnly, hideInProgress, labels }: OldChoices): PrFilter[] {
  const review = tab !== 'mine' && tab !== 'all'
  const wider = assignedOnly === false
  return [
    { id: 'requested', group: 'show', on: review, kept: true, terms: [{ field: 'review-requested', values: ['@me'] }] },
    { id: 'mine', group: 'show', on: tab === 'mine', kept: true, terms: [{ field: 'author', values: ['@me'] }] },
    // At hand for those who had it on: they had a checkbox for it.
    { id: 'unapproved', group: 'show', on: review && wider, kept: wider, terms: [
      // review:required misses repositories without a branch rule, so ask for what is not approved instead.
      { field: 'author', not: true, values: ['@me'] }, { field: 'draft', values: ['false'] }, { field: 'review', not: true, values: ['approved'] }] },
    // Without labels there was no checkbox and nothing was left out.
    { id: 'wip', group: 'narrow', on: !!labels.length && hideInProgress !== false, kept: !!labels.length, terms: [{ field: 'label', not: true, values: labels.length ? labels : [...WIP] }] }
  ]
}

/** Letters of a name, which has to fit a button, and of a description: Orca's tooltip does not wrap. */
export const MOST = { name: 40, description: 100 }
/** The person's own words for a filter. Blank ones are left out: storage takes no undefined. */
export function wordsOf(words: { name?: unknown; description?: unknown }): Pick<PrFilter, 'name' | 'description'> {
  const own = (text: unknown, most: number) => typeof text === 'string' && text.trim().length <= most && /[^\s\p{C}]/u.test(text) ? text.trim() : ''
  const [name, description] = [own(words.name, MOST.name), own(words.description, MOST.description)]
  return { ...(name && { name }), ...(description && { description }) }
}

const BUILT_IN = ['requested', 'mine', 'unapproved', 'wip']
/** The built-in filters as they are at first. */
export const atFirst = () => builtIns({ labels: WIP })
/** Each filter of the first group is counted by a search of its own. */
export const MOST_FILTERS = 20
/** Letters of a request in words. */
export const MOST_ASKED = 500
/** The saved filters. A damaged one is left out as a whole: without one of its terms it would show other PRs. */
export function savedFilters(saved: unknown): PrFilter[] {
  if (!Array.isArray(saved)) return builtIns({ labels: WIP })
  const filters = new Map<string, PrFilter>()
  for (const filter of saved as (Partial<PrFilter> | null)[]) {
    const { id, group, on, kept, terms } = filter ?? {}
    if (typeof id === 'string' && (BUILT_IN.includes(id) || wordsOf(filter!).name) && !filters.has(id) && (group === 'show' || group === 'narrow') && validTerms(terms))
      filters.set(id, { id, group, on: on === true, kept: kept === true, terms, ...wordsOf(filter!) })
  }
  return [...filters.values()]
}

/** The filters after changes asked for in words, or null when one of them no longer fits: then none is made. */
export function applied(all: PrFilter[], changes: PrFilterChange[]): PrFilter[] | null {
  let next = all
  for (const { id, gone, filter, change, before } of changes) {
    const at = next.findIndex(one => one.id === id)
    const { description, ...was } = next[at] ?? {} as PrFilter
    if (at < 0 && !filter) return null
    const rest = next.filter(one => one.id !== id)
    if (gone) {
      next = rest
      continue
    }
    // An old description must not stand for new conditions.
    const now = filter ?? { ...was, ...(description && !change?.terms && { description }), ...change }
    const to = before === 'end' || (before === undefined && at < 0) ? rest.length : before === undefined ? at : rest.findIndex(one => one.id === before)
    if (to < 0) return null
    next = [...rest.slice(0, to), now, ...rest.slice(to)]
  }
  return next.length > MOST_FILTERS ? null : next
}

/** Takes back in one step what turned `before` into `after`: a field, a filter's place among the others or its delete, and
 *  only where `all` still has it the way `after` left it. A filter that `after` added goes. */
export function undone(all: PrFilter[], before: PrFilter[], after: PrFilter[]): PrFilter[] {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const byId = (filters: PrFilter[], id: string) => filters.find(filter => filter.id === id)
  const back = (id: string): PrFilter | undefined => {
    const [old, left, now] = [byId(before, id), byId(after, id), byId(all, id)]
    if (!old) return left ? undefined : now
    if (!left) return now ?? old
    if (!now) return
    const { name, description, ...rest } = Object.fromEntries((['id', 'group', 'on', 'kept', 'terms', 'name', 'description'] as const)
      .map(key => [key, same(now[key], left[key]) ? old[key] : now[key]])) as PrFilter
    return { ...rest, ...wordsOf({ name, description }) }
  }
  const order = (filters: PrFilter[], other: PrFilter[]) => filters.filter(({ id }) => byId(other, id)).map(({ id }) => id)
  const [first, then] = same(order(all, after), order(after, all)) ? [before, all] : [all, before]
  return [...new Set([...first, ...then].map(({ id }) => id))].flatMap(id => back(id) ?? [])
}
