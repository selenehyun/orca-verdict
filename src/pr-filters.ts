import type { PrFilter, PrFilterSet, PrTerm } from 'orca'

/** What each qualifier may be asked for. GitHub answers 0 without an error for one it does not know, so nothing else reaches a search. */
const VALUES: Record<PrTerm['field'], (value: string) => boolean> = {
  'review-requested': value => value === '@me',
  author: value => value === '@me',
  draft: value => value === 'true' || value === 'false',
  review: value => ['none', 'required', 'approved', 'changes_requested'].includes(value),
  label: value => !!value.trim() && value.length <= 200
}

function validTerm(term: unknown): term is PrTerm {
  const { field, not, values } = (term ?? {}) as Partial<PrTerm>
  return typeof field === 'string' && Object.hasOwn(VALUES, field) && (not === undefined || not === true) &&
    Array.isArray(values) && values.length > 0 && values.length <= 10 && values.every(value => typeof value === 'string' && VALUES[field](value))
}
const validTerms = (terms: unknown): terms is PrTerm[] => Array.isArray(terms) && terms.length > 0 && terms.every(validTerm)

export function validSet(set: unknown): set is PrFilterSet {
  const { show, narrow } = (set ?? {}) as Partial<PrFilterSet>
  return [show, narrow].every(group => Array.isArray(group) && group.every(validTerms))
}

const termText = ({ field, not, values }: PrTerm, me: string) => `${not ? '-' : ''}${field}:${values.map(value =>
  field === 'label' ? `"${value.replace(/[\\"]/g, '\\$&')}"` : value === '@me' ? me : value).join(',')}`

/** The GitHub search of a set of filters: any of `show`, and all of `narrow`. Empty for every open PR. With `@me` it also names the set's list. */
export function searchOf({ show, narrow }: PrFilterSet, me = '@me'): string {
  const texts = show.map(terms => terms.map(term => termText(term, me)).join(' '))
  const any = texts.length > 1 ? `(${texts.map((text, i) => show[i]!.length > 1 ? `(${text})` : text).join(' OR ')})` : texts[0]
  return [any, ...narrow.flat().map(term => termText(term, me))].filter(Boolean).join(' ')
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
/** The saved filters. A damaged one is left out as a whole: without one of its terms it would show other PRs. */
export function savedFilters(saved: unknown): PrFilter[] {
  if (!Array.isArray(saved)) return builtIns({ labels: WIP })
  const filters = new Map<string, PrFilter>()
  for (const filter of saved as (Partial<PrFilter> | null)[]) {
    const { id, group, on, kept, terms } = filter ?? {}
    if (typeof id === 'string' && BUILT_IN.includes(id) && !filters.has(id) && (group === 'show' || group === 'narrow') && validTerms(terms))
      filters.set(id, { id, group, on: on === true, kept: kept === true, terms, ...wordsOf(filter!) })
  }
  return [...filters.values()]
}
