import type { PrFilter, PrFilterSet, PrTerm } from 'orca'
import { assert, test } from 'orca/testing'
import { applied, builtIns, githubSearchOf, savedFilters, searchOf, setOf, undone, validSet } from './pr-filters'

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

test('every kind of condition is written the way GitHub understands it, with an age worked out at each search', () => {
  const realNow = Date.now
  Date.now = () => 1798093800000
  try {
    // Each form was tried on public repositories: `author:a,b`, `-"fix" in:title` and `created:<@today-2d` find nothing.
    for (const [term, search, key] of [
      [{ field: 'created', values: ['older 2 days'] }, 'created:<2026-12-22T06:30:00Z', 'created:older 2 days'],
      [{ field: 'updated', values: ['newer 12 hours'] }, 'updated:>2026-12-23T18:30:00Z', 'updated:newer 12 hours'],
      [{ field: 'author', values: ['@me', 'mina'] }, '(author:dev OR author:mina)', '(author:@me OR author:mina)'],
      [{ field: 'author', not: true, values: ['app/dependabot', 'app/renovate'] }, '-author:app/dependabot -author:app/renovate', '-author:app/dependabot -author:app/renovate'],
      [{ field: 'title', not: true, values: ['release', 'bump version'] }, 'NOT "release" in:title NOT "bump version" in:title', 'NOT "release" in:title NOT "bump version" in:title'],
      [{ field: 'title', values: ['C#'] }, '"C#" in:title', '"C#" in:title'],
      [{ field: 'base', not: true, values: ['release/1.x'] }, '-base:"release/1.x"', '-base:"release/1.x"'],
      [{ field: 'status', values: ['failure', 'pending'] }, '(status:failure OR status:pending)', '(status:failure OR status:pending)'],
      [{ field: 'comments', values: ['<=0'] }, 'comments:<=0', 'comments:<=0']
    ] as [PrTerm, string, string][]) {
      const set = { show: [], narrow: [[term]] }
      assert.ok(validSet(set), search)
      assert.deepEqual([searchOf(set, 'dev'), searchOf(set)], [search, key])
    }
  } finally {
    Date.now = realNow
  }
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
    { field: 'author', values: ['@me repo:a/b'] }, { field: 'author', values: ['-x'] }, { field: 'author', values: ['a,b'] }, { field: 'mentions', values: ['org/team'] },
    { field: 'created', values: ['@today-3d'] }, { field: 'created', values: ['<2026-01-01'] }, { field: 'created', values: ['older 0 days'] }, { field: 'created', values: ['older 2 weeks'] },
    { field: 'created', not: true, values: ['older 2 days'] }, { field: 'updated', values: ['older 2 days', 'newer 3 days'] }, { field: 'comments', values: ['>=5 is:closed'] }, { field: 'comments', values: ['5'] },
    { field: 'status', values: ['error'] }, { field: 'title', values: ['a" repo:x/y "b'] }, { field: 'title', values: ['a\\'] }, { field: 'title', values: ['['] }, { field: 'title', values: ['a\nb'] },
    { field: 'base', values: ['main repo:x/y'] }, { field: 'base', values: ['"'] }, { field: 'draft', values: ['true', 'false'] }, { field: 'draft', values: ['false OR is:closed'] },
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
  assert.deepEqual(savedFilters([null, 3, good, { ...good, on: false }, { ...good, id: 'other' }, { ...good, id: 'own-1', name: 'Ours' }, { ...good, id: 'own-2', name: 'Broken', terms: [] }, { ...good, id: 'requested', group: 'both' },
    { ...good, id: 'unapproved', terms: [...unapproved.slice(0, 2), { field: 'repo', values: ['a/b'] }] }, { id: 'wip', group: 'narrow', on: 'yes', terms: wip }]),
  [good, { ...good, id: 'own-1', name: 'Ours' }, { id: 'wip', group: 'narrow', on: false, kept: false, terms: wip }])
  assert.deepEqual(savedFilters([]), [])
  for (const saved of [null, undefined, {}, 'x']) assert.deepEqual(states(savedFilters(saved)), ['requested on kept', 'mine kept', 'unapproved', 'wip on kept'])
})

const own = (id: string, change: Partial<PrFilter> = {}): PrFilter => ({ id, group: 'show', on: true, kept: true, name: id, terms: mine, ...change })

test('changes are made in order and at the place asked for, and all of them or none', () => {
  const all = [own('a', { description: 'Old words' }), own('b'), own('c')]
  const ids = (changes: Parameters<typeof applied>[1]) => applied(all, changes)?.map(({ id }) => id).join('')
  assert.equal(ids([{ id: 'd', filter: own('d'), before: 'b' }, { id: 'c', gone: true }, { id: 'a', change: {}, before: 'end' }]), 'dba')
  assert.equal(ids([{ id: 'b', change: { on: false } }, { id: 'd', filter: own('d') }]), 'abcd')
  // A filter that is there is put back in its own place.
  assert.equal(ids([{ id: 'b', filter: own('b', { on: false }) }]), 'abc')
  for (const wrong of [{ id: 'x', gone: true as const }, { id: 'x', change: { on: true } }, { id: 'a', change: {}, before: 'x' }, { id: 'a', change: {}, before: 'a' }])
    assert.equal(ids([{ id: 'b', change: { on: false } }, wrong]), undefined)
  // Words that told of the old conditions go with them.
  assert.deepEqual(applied(all, [{ id: 'a', change: { terms: requested } }])![0], { id: 'a', group: 'show', on: true, kept: true, name: 'a', terms: requested })
  assert.equal(applied(all, [{ id: 'a', change: { on: false } }])![0]!.description, 'Old words')
  assert.equal(applied([], Array.from({ length: 21 }, (_, i) => ({ id: `n${i}`, filter: own(`n${i}`) }))), null)
})

test('Undo takes back everything one request did and nothing the person did since', () => {
  const before = [own('a'), own('b'), own('c')]
  const after = applied(before, [{ id: 'a', gone: true }, { id: 'b', change: { name: 'B', on: false } }, { id: 'c', change: {}, before: 'b' }, { id: 'n', filter: own('n') }])!
  assert.deepEqual(undone(after, before, after), before)
  const since = [...after.map(filter => filter.id === 'c' ? { ...filter, on: false } : filter), own('later')]
  assert.deepEqual(undone(since, before, after), [own('a'), own('b'), own('c', { on: false }), own('later')])
  assert.deepEqual(undone(after.filter(({ id }) => id !== 'c'), before, after).map(({ id }) => id), ['a', 'b'])
  // Of a filter it changed, only what it changed goes back, and not what the person changed after it.
  const edited = after.map(filter => filter.id === 'b' ? { ...filter, on: true, kept: false, description: 'Typed later' } : filter)
  assert.deepEqual(undone(edited, before, after)[1], own('b', { kept: false, description: 'Typed later' }))
  assert.deepEqual(undone(after.map(filter => filter.id === 'b' ? { ...filter, name: 'Mine now' } : filter), before, after)[1], own('b', { name: 'Mine now' }))
  assert.deepEqual(undone(after.filter(({ id }) => id !== 'b'), before, after).map(({ id }) => id), ['a', 'c'])
  // So does an order of theirs.
  assert.deepEqual(undone([own('later'), ...[...after].reverse()], before, after).map(({ id }) => id), ['later', 'b', 'c', 'a'])
})

test('a saved open filter can share a list with a merged filter and both honor the narrow filters', () => {
  const merged: PrTerm[] = [{ field: 'state', values: ['merged'] }]
  const filters = { show: [requested, merged], narrow: [wip] }
  assert.ok(validSet(filters))
  assert.equal(githubSearchOf(filters, 'dev'), '((is:open review-requested:dev) OR (is:merged)) -label:"WIP","DMG"')
  assert.equal(githubSearchOf({ show: [requested], narrow: [] }, 'dev'), 'is:open review-requested:dev')
  assert.equal(githubSearchOf({ show: [], narrow: [[{ field: 'state', values: ['unmerged'] }]] }, 'dev'), '(is:closed is:unmerged)')
  assert.equal(validSet({ show: [[{ field: 'state', values: ['closed repo:other/project'] }]], narrow: [] }), false)
})

test('moving a state condition between show and narrow cannot reuse the list with the other meaning', () => {
  const state: PrTerm[] = [{ field: 'state', values: ['merged'] }]
  assert.equal(searchOf({ show: [[...mine, ...state]], narrow: [] }), '((author:@me is:merged))')
  assert.equal(searchOf({ show: [mine], narrow: [state] }), '((is:open author:@me)) is:merged')
})
