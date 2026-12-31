import { assert, test } from 'orca/testing'
import type { PrFilter, PrTerm } from 'orca'
import { visibleSuggestions, type PrSuggestion } from './pr-suggestions'
import type { Locale } from './i18n'

const orders = { made: [], selected: 'updated-desc' }
const labelHint: PrSuggestion = { sentence: 'Show {label}', filters: [{ group: 'narrow', terms: [{ field: 'label', values: ['{label}'] }] }] }
const draftHint: PrSuggestion = { sentence: 'Hide drafts', filters: [{ group: 'narrow', terms: [{ field: 'draft', values: ['false'] }] }] }

test('each 304 px locale keeps a measured fitting sentence and drops a wider one', () => {
  const fits: Record<Locale, string> = {
    // These were measured in the real component with the locale's Send button.
    en: 'PRs with the bug label', ko: '오래 기다린 순으로 보여줘',
    ja: 'フィルターの名前変更・削除', zh: '带有 bug 标签的 PR', es: 'Mayor espera primero',
    fr: 'Plus longue attente', pt: 'Mescladas há até 14 d'
  }
  for (const lang of Object.keys(fits) as Locale[]) {
    const sentence = fits[lang]
    assert.deepEqual(visibleSuggestions([{ ...draftHint, sentence }], [], orders, lang), [sentence])
    assert.deepEqual(visibleSuggestions([{ ...draftHint, sentence: sentence + ' ' + sentence }], [], orders, lang), [])
  }
})

test('suggestions bind a known label, skipping existing filters, orders and proven no-ops', () => {
  assert.deepEqual(visibleSuggestions([labelHint], [], orders, 'en'), [])
  assert.deepEqual(visibleSuggestions([labelHint], [], orders, 'en', 'bug'), ['Show bug'])
  const saved: PrFilter = { id: 'own-bug', name: 'Bug', group: 'narrow', on: true, kept: true, terms: [{ field: 'label', values: ['bug'] }] }
  assert.deepEqual(visibleSuggestions([labelHint], [saved], orders, 'en', 'bug'), [])
  assert.deepEqual(visibleSuggestions([draftHint], [], orders, 'en', undefined, draftHint.filters[0]!.terms), [])
  // One condition that no PR meets empties the list, unless the example also brings in other PRs.
  const failed: PrTerm = { field: 'status', values: ['failure'] }
  const mine: PrTerm = { field: 'author', values: ['@me'] }
  const hint = (...terms: PrTerm[]): PrSuggestion => ({ sentence: 'Mine that fail', filters: [{ group: 'narrow', terms }] })
  assert.deepEqual(visibleSuggestions([hint(mine, failed)], [], orders, 'en', undefined, [], [failed]), [])
  assert.deepEqual(visibleSuggestions([hint(mine, { ...failed, not: true })], [], orders, 'en', undefined, [], [failed]), ['Mine that fail'])
  assert.deepEqual(visibleSuggestions([hint({ field: 'state', values: ['closed'] }, failed)], [], orders, 'en', undefined, [], [failed]), ['Mine that fail'])
  const sort: PrSuggestion = { sentence: 'Oldest update', filters: [], order: { name: 'Past updates', sort: 'updated-asc' } }
  assert.deepEqual(visibleSuggestions([sort], [], orders, 'en'), ['Oldest update'])
  assert.deepEqual(visibleSuggestions([sort], [], { ...orders, made: [{ id: 'order-used', name: 'Waiting', sort: 'updated-asc' }] }, 'en'), [])
})
