import type { PrFilter, PrTerm } from 'orca'
import { MOST_FILTERS } from './pr-filters'
import type { Locale } from './i18n'
import { orderIssue, sortOf, type Orders, type PrSort } from './pr-sort'

export type PrSuggestion = {
  sentence: string
  filters: Pick<PrFilter, 'group' | 'terms'>[]
  order?: { id?: string; name: string; sort: PrSort }
}

/** What is true of the loaded rows, as counts only: this goes to the person's agent. `complete`: the list has no other rows. */
export type PrFacts = { complete: boolean } & Record<(typeof FACTS)[number], number>
export const FACTS = ['shown', 'drafts', 'failing', 'changesRequested', 'approved', 'reviewRequired', 'waiting', 'merged', 'bots', 'label'] as const

/** What the box shows at each key of a person typing this. A Korean syllable comes as its first consonant, with its vowel, then whole: ㄱ, 거, 검. */
export function typingSteps(sentence: string, locale: Locale) {
  let before = ''
  return Array.from(new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(sentence), ({ segment }) => segment).flatMap(letter => {
    const at = letter.length === 1 && /[가-힣]/.test(letter) ? letter.charCodeAt(0) - 0xac00 : -1
    const keys = at < 0 ? [letter] : ['ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(at / 588)]!, String.fromCharCode(0xac00 + at - at % 28), ...(at % 28 ? [letter] : [])]
    const steps = keys.map(key => before + key)
    before += letter
    return steps
  })
}

/** The placeholder's content area in the 304 px Orca sidebar, after the localized Send button. */
export const SUGGESTION_WIDTH: Record<Locale, number> = { en: 155, ko: 152, ja: 161, zh: 160, es: 147, fr: 135, pt: 147 }
export const safeSuggestionLabel = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,11}$/u
export const SUGGESTION_MAX = 120
export const suggestionLook = (locale: Locale) => locale === 'ko' ? 12.4 : locale === 'ja' ? 12.25 : 14.16

export function suggestionFits(sentence: string, locale: Locale) {
  // shortcut: 14 px Geist and CJK fallback advances, use measured Input metrics if Orca exposes them.
  let width = 0
  for (const glyph of sentence) {
    const char = /\p{Script=Latin}/u.test(glyph) ? glyph.normalize('NFD')[0]! : glyph
    if (/\p{Mark}/u.test(char)) continue
    width += /[ ilI.,'!|:;]/.test(char) ? 3.55 : /[frtJ()[\]]/.test(char) ? 5.25 :
      /[MW]/.test(char) ? 12.5 : /[mw@%]/.test(char) ? 11.7 :
      /[A-Z]/.test(char) ? 9.3 : /[a-z0-9]/.test(char) ? 7.75 :
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(char) ? suggestionLook(locale) :
      /[\p{P}\p{Sm}]/u.test(char) ? 8 : 14.16
  }
  return width <= SUGGESTION_WIDTH[locale]
}

function conditionKey(terms: PrTerm[]) {
  return JSON.stringify(terms.map(({ field, not, values }) =>
    JSON.stringify([field, !!not, [...new Set(values.map(value => value.toLowerCase()))].sort()])
  ).sort())
}

export function visibleSuggestions(examples: PrSuggestion[], filters: PrFilter[], orders: Orders, locale: Locale, label?: string, redundant: PrTerm[] = [], empty: PrTerm[] = [], drop?: (reason: 'label' | 'width' | 'duplicate' | 'limit' | 'order' | 'empty' | 'unchanged') => void) {
  const known = new Set(filters.map(filter => filter.group + conditionKey(filter.terms)))
  const always = new Set(redundant.map(term => conditionKey([term])))
  const never = new Set(empty.map(term => conditionKey([term])))
  const result: string[] = []
  const seen = new Set<string>()
  for (const example of examples) {
    if (example.sentence.includes('{label}') && (!label || !safeSuggestionLabel.test(label))) { drop?.('label'); continue }
    const sentence = example.sentence.replaceAll('{label}', label ?? '')
    if (!suggestionFits(sentence, locale)) { drop?.('width'); continue }
    if (filters.length + example.filters.length > MOST_FILTERS) { drop?.('limit'); continue }
    if (result.includes(sentence)) { drop?.('duplicate'); continue }
    const onlyNarrow = example.filters.every(filter => filter.group === 'narrow' &&
      !filter.terms.some(term => ['state', 'closed', 'merged'].includes(term.field)))
    if (onlyNarrow && example.filters.some(({ terms }) => terms.some(term => never.has(conditionKey([term]))))) { drop?.('empty'); continue }
    const key = JSON.stringify([example.filters.map(filter => [filter.group, conditionKey(filter.terms)]).sort(), example.order?.sort, example.order?.id, example.order?.id ? example.order.name : undefined])
    if (seen.has(key)) { drop?.('duplicate'); continue }
    const newFilter = example.filters.some(({ group, terms }) => {
      const bound = terms.map(term => ({ ...term, values: term.values.map(value => value.replaceAll('{label}', label ?? '')) }))
      return !known.has(group + conditionKey(bound)) && (!onlyNarrow || bound.some(term => !always.has(conditionKey([term]))))
    })
    const order = example.order
    const target = order?.id ? orders.made.find(saved => saved.id === order.id) : undefined
    if (order && (order.id && !target || orderIssue(orders, { ...order, id: order.id ?? '' }))) { drop?.('order'); continue }
    const newOrder = order && (target ? target.name !== order.name || target.sort !== order.sort :
      order.sort !== sortOf(orders) && !orders.made.some(saved => saved.sort === order.sort))
    if (newFilter || newOrder) {
      seen.add(key)
      result.push(sentence)
    } else drop?.('unchanged')
  }
  return result
}
