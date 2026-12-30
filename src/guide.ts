export type Guides = { mapSeen: boolean; day?: number }

type GuideCheck = {
  saved: Guides | null
  off: boolean
  used: boolean
  tutorial: boolean
  other: boolean
  popup: boolean
  writing: boolean
  selecting: boolean
  scrolling: boolean
  inactive: boolean
  outside: boolean
}

export function guideBlock(c: GuideCheck) {
  if (!c.saved) return 'storage'
  if (c.off) return 'off'
  if (c.saved.mapSeen) return 'seen'
  if (c.used) return 'used'
  if (c.tutorial) return 'tutorial'
  if (c.other) return 'other'
  if (c.popup) return 'popup'
  if (c.writing) return 'writing'
  if (c.selecting) return 'selection'
  if (c.scrolling) return 'scroll'
  if (c.inactive) return 'inactive'
  if (c.outside) return 'target'
  return null
}

type GuideStorage = {
  get(key: string): Promise<unknown>
  set(key: string, value: Guides): Promise<void>
}

export const guideDay = (date = new Date()) => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()

export function guideQueue(storage: GuideStorage, welcome: Promise<{ keys: string[]; seen: boolean; used: boolean }>, now = () => new Date()) {
  const key = 'guides'
  const tourKey = 'cursor.tutorial'
  const mapKey = 'verdict.reviewOrder.guide'
  let saved = Promise.all([storage.get(key), storage.get(tourKey), storage.get(mapKey), welcome])
    .then(async ([value, oldTour, oldMap, { keys, seen, used }]): Promise<Guides | null> => {
      if (value != null) {
        const v = value as Partial<Guides>
        return typeof v.mapSeen === 'boolean' && (v.day === undefined || Number.isSafeInteger(v.day)) ? v as Guides : null
      }
      if (keys.includes(key) || (oldTour == null && keys.includes(tourKey)) || (oldMap == null && keys.includes(mapKey))) return null
      const initial = { mapSeen: seen || used || oldMap === true || oldTour === 'done' || oldTour === 'skipped' || oldTour === 'told' }
      if (!initial.mapSeen) await storage.set(key, initial)
      return initial
    }).catch(() => null)

  function take(used: boolean) {
    const claim = saved.then(async (state) => {
      const day = guideDay(now())
      if (!state || state.mapSeen || (!used && state.day === day)) return { state, accepted: false }
      const next = { ...state, mapSeen: true, ...(!used && { day }) }
      await storage.set(key, next)
      return { state: next, accepted: true }
    }).catch(() => ({ state: null, accepted: false }))
    saved = claim.then(({ state }) => state)
    return claim
  }

  return { state: () => saved, claim: () => take(false), used: () => take(true) }
}
