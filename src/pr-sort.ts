export const SORTS = ['updated-desc', 'updated-asc', 'created-asc'] as const
export type PrSort = (typeof SORTS)[number]

export function validSort(sort: unknown): sort is PrSort {
  return SORTS.some(value => value === sort)
}

export function sortedListKey(filters: string, sort: PrSort) {
  // Keep the key of every saved list from before sorting was added.
  return sort === 'updated-desc' ? filters : JSON.stringify([sort, filters])
}
