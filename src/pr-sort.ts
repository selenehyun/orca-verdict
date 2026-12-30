import { MOST, wordsOf } from './pr-filters'
import { t } from './i18n'

export const SORTS = ['updated-desc', 'updated-asc', 'created-asc'] as const
export const DATE_SORTS = [...SORTS, 'created-desc'] as const
export type PrSort = (typeof DATE_SORTS)[number]
export type MadeOrder = { id: string; name: string; sort: PrSort }
export type Orders = { selected: string; made: MadeOrder[] }
export type OrderChange = { id: string; order: MadeOrder | null }
export const MAX_ORDERS = 20

export function validSort(sort: unknown): sort is PrSort {
  return DATE_SORTS.some(value => value === sort)
}

export function validOrder(value: unknown): value is MadeOrder {
  if (!value || typeof value !== 'object') return false
  const { id, name, sort } = value as Partial<MadeOrder>
  return typeof id === 'string' && /^order-[\w-]{1,80}$/.test(id) &&
    typeof name === 'string' && name.length <= MOST.name && !/[\p{Cc}\p{Bidi_Control}]/u.test(name) && wordsOf({ name }).name === name && validSort(sort)
}

export function savedOrders(value: unknown): Orders {
  if (validSort(value)) return { selected: value, made: [] }
  const data = value as Partial<Orders> | null
  const made: MadeOrder[] = []
  if (Array.isArray(data?.made)) for (const entry of data.made) {
    if (validOrder(entry) && !made.some(order => order.id === entry.id || order.name === entry.name)) {
      const { id, name, sort } = entry
      made.push({ id, name, sort })
    }
    if (made.length === MAX_ORDERS) break
  }
  const selected = data?.selected
  return { selected: selected && (validSort(selected) || made.some(order => order.id === selected)) ? selected : 'updated-desc', made }
}

export function orderIssue(before: Orders, order: MadeOrder) {
  const name = order.name.toLowerCase()
  if (SORTS.some(sort => t(`prs.sort.${sort}`).toLowerCase() === name) ||
    before.made.some(entry => entry.id !== order.id && entry.name.toLowerCase() === name)) return 'prs.sortNameTaken'
  if (before.made.length >= MAX_ORDERS && !before.made.some(entry => entry.id === order.id)) return 'prs.sortLimit'
}

export function applyOrder(before: Orders, { id, order }: OrderChange): Orders | null {
  const index = before.made.findIndex(entry => entry.id === id)
  if (!order && index < 0) return null
  if (order && (!validOrder(order) || order.id !== id || orderIssue(before, order))) return null
  const made = [...before.made]
  if (index < 0) made.push(order!)
  else made.splice(index, 1, ...(order ? [order] : []))
  return { made, selected: order ? id : before.selected === id ? 'updated-desc' : before.selected }
}

export function sortOf({ selected, made }: Orders): PrSort {
  return validSort(selected) ? selected : made.find(order => order.id === selected)?.sort ?? 'updated-desc'
}

export function sortedListKey(filters: string, sort: PrSort) {
  // Keep the key of every saved list from before sorting was added.
  return sort === 'updated-desc' ? filters : JSON.stringify([sort, filters])
}
