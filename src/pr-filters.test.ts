import type { PrFilter, PrFilterSet, PrTerm } from 'orca'
import { assert, test } from 'orca/testing'
import { builtIns, savedFilters, searchOf, setOf, validSet } from './pr-filters'

const requested: PrTerm[] = [{ field: 'review-requested', values: ['@me'] }]
const mine: PrTerm[] = [{ field: 'author', values: ['@me'] }]
const unapproved: PrTerm[] = [{ field: 'author', not: true, values: ['@me'] }, { field: 'draft', values: ['false'] }, { field: 'review', not: true, values: ['approved'] }]
const wip: PrTerm[] = [{ field: 'label', not: true, values: ['WIP', 'DMG'] }]

test('the first group is joined with OR, the second with AND, and @me becomes the account', () => {
  for (const [set, search] of [
    [{ show: [], narrow: [] }, ''],
    [{ show: [], narrow: [wip] }, '-label:"WIP","DMG"'],
    [{ show: [requested], narrow: [] }, 'review-requested:dev'],
    [{ show: [unapproved], narrow: [] }, '-author:dev draft:false -review:approved'],
    [{ show: [requested, mine], narrow: [wip] }, '(review-requested:dev OR author:dev) -label:"WIP","DMG"'],
    [{ show: [requested, mine, unapproved], narrow: [wip, [{ field: 'draft', values: ['false'] }]] },
      '(review-requested:dev OR author:dev OR (-author:dev draft:false -review:approved)) -label:"WIP","DMG" draft:false']
  ] as [PrFilterSet, string][]) assert.equal(searchOf(set, 'dev'), search)
})

test('a label cannot end its quotes and add a qualifier', () => {
  assert.equal(searchOf({ show: [], narrow: [[{ field: 'label', values: ['a" repo:x/y "', 'b\\'] }]] }), 'label:"a\\" repo:x/y \\"","b\\\\"')
})

test('only known qualifiers with known values are accepted', () => {
  const ok = (...terms: unknown[]) => validSet({ show: [terms], narrow: [] })
  for (const terms of [requested, mine, unapproved, wip]) assert.ok(ok(...terms))
  for (const term of [
    { field: 'repo', values: ['a/b'] }, { field: 'org', values: ['a'] }, { field: 'user', values: ['a'] }, { field: 'is', values: ['closed'] },
    { field: 'sort', values: ['created'] }, { field: 'toString', values: ['x'] }, { field: '__proto__', values: ['x'] }, { field: ['label'], values: ['x'] },
    { field: 'author', values: ['@me repo:a/b'] }, { field: 'author', values: ['someone'] }, { field: 'draft', values: ['false OR is:closed'] },
    { field: 'draft', values: [false] }, { field: 'review', values: ['*'] }, { field: 'label', values: [' '] }, { field: 'label', values: ['x'.repeat(201)] },
    { field: 'label', values: [] }, { field: 'label', values: 'WIP' }, { field: 'label', values: Array(11).fill('x') }, { field: 'label', not: 'yes', values: ['x'] },
    { field: 'label' }, {}, null, 'is:closed', 1
  ]) assert.equal(ok(...mine, term), false, JSON.stringify(term))
  for (const set of [null, 'is:closed', [], {}, { show: [] }, { show: 'x', narrow: [] }, { show: [[]], narrow: [] }, { show: [mine[0]], narrow: [] }]) assert.equal(validSet(set), false, JSON.stringify(set))
})

const states = (filters: PrFilter[]) => filters.map(({ id, on, kept }) => `${id}${on ? ' on' : ''}${kept ? ' kept' : ''}`)

test('the choices of 0.10.0 become the filters that show the same list, and unknown ones the defaults', () => {
  const labels = ['WIP', 'DMG']
  for (const [old, search, expected] of [
    [{}, 'review-requested:@me -label:"WIP","DMG"', ['requested on kept', 'mine kept', 'unapproved', 'wip on kept']],
    [{ tab: 'review', assignedOnly: false, hideInProgress: false }, '(review-requested:@me OR (-author:@me draft:false -review:approved))', ['requested on kept', 'mine kept', 'unapproved on kept', 'wip kept']],
    [{ tab: 'mine', assignedOnly: true, hideInProgress: true }, 'author:@me -label:"WIP","DMG"', ['requested kept', 'mine on kept', 'unapproved', 'wip on kept']],
    [{ tab: 'all', assignedOnly: false, hideInProgress: false }, '', ['requested kept', 'mine kept', 'unapproved kept', 'wip kept']],
    [{ tab: 7, assignedOnly: 'no', hideInProgress: null }, 'review-requested:@me -label:"WIP","DMG"', ['requested on kept', 'mine kept', 'unapproved', 'wip on kept']]
  ] as const) {
    const filters = builtIns({ ...old, labels })
    assert.equal(searchOf(setOf(filters)), search)
    assert.deepEqual(states(filters), expected)
  }
  // No labels: nothing was left out, but the filter is there to turn on.
  const none = builtIns({ labels: [] })
  assert.deepEqual(states(none), ['requested on kept', 'mine kept', 'unapproved', 'wip'])
  assert.deepEqual(none[3]!.terms, wip)
})

test('own words are kept trimmed, and unusable ones do not cost the filter', () => {
  const filter = { id: 'mine', group: 'show', on: true, kept: true, terms: mine }
  for (const [words, kept] of [
    [{ name: ' Ours ', description: 'What I opened' }, { name: 'Ours', description: 'What I opened' }],
    [{ name: '  ', description: 3 }, {}], [{ name: null }, {}], [{ name: 'x'.repeat(41), description: 'x'.repeat(101) }, {}], [{ name: '\u200b' }, {}], [{ name: '👩‍💻' }, { name: '👩‍💻' }],
    [{ name: 'x'.repeat(40) }, { name: 'x'.repeat(40) }]
  ]) assert.deepEqual(savedFilters([{ ...filter, ...words }]), [{ ...filter, ...kept }])
})

test('damaged saved filters are left out as a whole, and nothing usable means the built-in ones', () => {
  const good = { id: 'mine', group: 'show', on: true, kept: false, terms: mine }
  assert.deepEqual(savedFilters([null, 3, good, { ...good, on: false }, { ...good, id: 'other' }, { ...good, id: 'requested', group: 'both' },
    { ...good, id: 'unapproved', terms: [...unapproved.slice(0, 2), { field: 'repo', values: ['a/b'] }] }, { id: 'wip', group: 'narrow', on: 'yes', terms: wip }]),
  [good, { id: 'wip', group: 'narrow', on: false, kept: false, terms: wip }])
  assert.deepEqual(savedFilters([]), [])
  for (const saved of [null, undefined, {}, 'x']) assert.deepEqual(states(savedFilters(saved)), ['requested on kept', 'mine kept', 'unapproved', 'wip on kept'])
})
